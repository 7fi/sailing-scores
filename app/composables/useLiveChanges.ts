import type { RegattaSummary, ScoredSoFar, StandingRow } from '~~/shared/types/api'
import { anyChange, changesText, compare, look, regattaState, tidy, type Changes, type Kept } from '~~/shared/utils/liveChanges'

const KEY = 'regattas-seen'

/** What a regatta page passes on to its tables to mark what's new. */
export interface LiveChanges extends Changes {
  text: string
  /** When the reader last saw the regatta as it was before (ms). */
  since: number
}

/**
 * What changed at a regatta since the reader last looked, or null. While it's being sailed, how it looked is kept
 * in the browser and compared with on every refresh. Once it's over that's done one last time.
 */
export function useLiveChanges(source: () => { regatta: RegattaSummary; standings: StandingRow[]; scored: ScoredSoFar } | null | undefined) {
  const changes = shallowRef<LiveChanges | null>(null)

  function check() {
    const page = source()
    if (!page) return
    const { regatta, standings, scored } = page
    if (regatta.status === 'scheduled') return
    let all: Record<string, Kept> = {}
    try {
      all = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    } catch {
      // Nothing kept, or not allowed: only this page's own refreshes can be compared.
    }
    const before = all[regatta.id] ?? own
    const over = regatta.status === 'final'
    if (over && !before) return
    const state = regattaState(regatta, standings, scored.races)
    const kept = look(before, state, Date.now())
    const found = compare(kept.base.state, state)
    changes.value = anyChange(found) ? { ...found, text: changesText(found, regatta.singlehanded ? 'sailor' : 'team'), since: kept.base.to } : null
    own = over ? undefined : kept
    const { [regatta.id]: _this, ...others } = all
    try {
      localStorage.setItem(KEY, JSON.stringify(tidy(over ? others : { ...others, [regatta.id]: kept }, Date.now())))
    } catch {
      // Full or turned off.
    }
  }
  let own: Kept | undefined

  if (import.meta.client) {
    // The page from the server can't have this, so it's added once that has been taken over.
    if (useNuxtApp().isHydrating) onMounted(check)
    else check()
    watch(source, check)
  }
  return changes
}
