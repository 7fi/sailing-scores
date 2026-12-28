import type { Division } from '~~/shared/scoring/types'
import type { ManageRegatta } from '~~/shared/types/api'
import { isBlankFinish, type FinishInput } from '~~/shared/validation/finishes'
import type { RegattaKey } from '~/services/regattas'
import { saveRace } from '~/services/scoring'

/** A race to score: one division's, or every division's in combined scoring (`division` null). */
export interface RaceSlot {
  number: number
  division: Division | null
}
export const raceLabel = (s: RaceSlot) => `${s.division ?? ''}${s.number}`

/** One race's finishes as typed in. Boats left blank aren't listed. */
export type RaceDraft = RaceSlot & { finishes: FinishInput[] }

/** One text for a race's finishes, the same whatever order they're in. */
export const finishesText = (finishes: FinishInput[]) =>
  JSON.stringify(
    finishes
      .filter((f) => !isBlankFinish(f))
      .map((f) => [f.division, f.entryId, f.place, f.code, f.assignedPoints])
      .sort((a, b) => String(a).localeCompare(String(b))),
  )

/** How often to try again while finishes are waiting for a connection. */
const RETRY_SECONDS = 15

/**
 * The finishes typed in on this device that aren't saved yet, race by race. Pressing Save without a connection
 * leaves a race waiting, and it's sent as soon as the site can be reached, whichever manage page is open.
 */
export function useRaceDrafts(key: Ref<RegattaKey>, data: Ref<ManageRegatta>, refresh: () => Promise<boolean>) {
  const { drafts, ready, put, remove } = useDeviceDrafts<RaceDraft>(() => `races:${key.value.season}/${key.value.slug}`)
  const waiting = computed(() => Object.keys(drafts.value).filter((label) => drafts.value[label]!.waiting))
  const refused = computed(() => Object.keys(drafts.value).filter((label) => drafts.value[label]!.errors))

  const saved = (slot: RaceSlot) =>
    finishesText(data.value.finishes.filter((f) => f.number === slot.number && (!slot.division || f.division === slot.division)))

  /** Keep what's typed in for a race, or drop it if that's what is saved. */
  function keep(slot: RaceSlot, finishes: FinishInput[]) {
    const label = raceLabel(slot)
    const typed = finishesText(finishes)
    const before = drafts.value[label]
    if (typed === saved(slot)) remove(label)
    else if (!before || finishesText(before.value.finishes) !== typed) {
      put(label, { value: { ...slot, finishes: finishes.filter((f) => !isBlankFinish(f)) }, base: before?.base ?? saved(slot), at: Date.now() })
    }
  }

  let sending: Promise<unknown> | null = null
  /** Send one race's draft. True once it's saved; false leaves it waiting, or with the site's reasons in `errors`. */
  async function send(label: string): Promise<boolean> {
    const draft = drafts.value[label]
    if (!draft) return true
    const { number, division, finishes } = draft.value
    put(label, { ...draft, errors: undefined })
    try {
      await saveRace(key.value, { number, division, finishes })
    } catch (e) {
      const now = drafts.value[label]
      if (now) put(label, isOffline(e) ? { ...now, waiting: true } : { ...now, waiting: false, errors: apiErrors(e) })
      return false
    }
    // Anything typed while it was on its way is still unsaved.
    const now = drafts.value[label]
    if (now && finishesText(now.value.finishes) === finishesText(finishes)) remove(label)
    return true
  }

  /**
   * Save a race. While others are waiting for a connection it joins them right away, so the scorer isn't kept
   * waiting too. 'refused' leaves the site's reasons in its draft's `errors`.
   */
  async function save(slot: RaceSlot, finishes: FinishInput[]): Promise<'saved' | 'waiting' | 'refused'> {
    keep(slot, finishes)
    const label = raceLabel(slot)
    const draft = drafts.value[label]
    if (!draft) return 'saved'
    if (waiting.value.some((l) => l !== label) || !navigator.onLine) {
      put(label, { ...draft, at: Date.now(), waiting: true, errors: undefined })
      retry()
      return 'waiting'
    }
    const attempt = send(label)
    sending = attempt
    const ok = await attempt
    sending = null
    if (ok) await refresh()
    return ok ? 'saved' : drafts.value[label]?.waiting ? 'waiting' : 'refused'
  }

  /** Try the waiting races again, oldest first. One that someone else saved in the meantime is left for the user to look at. */
  async function retry() {
    if (sending || !waiting.value.length || !navigator.onLine) return
    sending = (async () => {
      if (!(await refresh())) return
      for (const label of waiting.value.toSorted((a, b) => drafts.value[a]!.at - drafts.value[b]!.at)) {
        const draft = drafts.value[label]!
        if (saved(draft.value) !== draft.base) {
          put(label, { ...draft, waiting: false, errors: ['Someone else saved this race in the meantime. Check it, then save yours or discard it.'] })
        } else if (!(await send(label)) && drafts.value[label]?.waiting) return
      }
      await refresh()
    })()
    await sending.catch(() => {})
    sending = null
  }

  /** Closing the page would leave these unsent until it's opened again. */
  const warn = (e: BeforeUnloadEvent) => {
    if (waiting.value.length) e.preventDefault()
  }
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    timer = setInterval(retry, RETRY_SECONDS * 1000)
    window.addEventListener('online', retry)
    window.addEventListener('beforeunload', warn)
    retry()
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    window.removeEventListener('online', retry)
    window.removeEventListener('beforeunload', warn)
  })

  return { drafts, ready, waiting, refused, saved, keep, save, retry, discard: (slot: RaceSlot) => remove(raceLabel(slot)) }
}

export type RaceDrafts = ReturnType<typeof useRaceDrafts>
