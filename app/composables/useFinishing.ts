import type { Division, FinishCode } from '~~/shared/scoring/types'
import type { ManageRegatta } from '~~/shared/types/api'
import { lastPlace, moveFinish, takeOutFinish, type Places } from '~~/shared/utils/finishOrder'

/** One boat in the race being scored. */
export interface RaceRow {
  key: string
  entryId: number
  division: Division
  entry: ManageRegatta['entries'][number]
  /** The boat this team sails in this race, from the rotation. */
  sail: string
  /** v-model on a number input gives numbers once typed in, strings when empty. */
  place: string | number
  code: FinishCode | ''
  assigned: string | number
  points: number | null
}

export const toNumber = (v: string | number) => (typeof v === 'number' ? v : v.trim() === '' ? null : Number(v))

const UNDO_STEPS = 100

/** Giving boats places and codes as they finish, with each step undoable. `rows` is the race; nothing is saved here. */
export function useFinishing(rows: Ref<RaceRow[]>, fleet: Ref<number>) {
  const places = (): Places => rows.value.map((r) => toNumber(r.place))
  const highest = computed(() => lastPlace(places()))
  const canFinish = (r: RaceRow) => toNumber(r.place) == null && !r.code && highest.value < fleet.value
  /** Boats in finishing order. */
  const order = computed(() =>
    rows.value.filter((r) => toNumber(r.place) != null).sort((a, b) => toNumber(a.place)! - toNumber(b.place)!),
  )

  // Each step is the race before and after it, so that one is only undone if nothing was typed over it since.
  type State = Pick<RaceRow, 'place' | 'code' | 'assigned'>[]
  const state = (): State => rows.value.map(({ place, code, assigned }) => ({ place: toNumber(place) ?? '', code, assigned: toNumber(assigned) ?? '' }))
  const same = (a: State, b: State) => JSON.stringify(a) === JSON.stringify(b)
  const steps = shallowRef<{ before: State; after: State }[]>([])
  function step(change: () => void) {
    const before = state()
    change()
    const after = state()
    if (!same(before, after)) steps.value = [...steps.value.slice(1 - UNDO_STEPS), { before, after }]
  }
  const setPlaces = (next: Places) => rows.value.forEach((r, i) => (r.place = next[i] ?? ''))
  const indexOf = (r: RaceRow) => rows.value.findIndex((x) => x.key === r.key)

  return {
    highest,
    canFinish,
    order,
    /** The boat that just crossed the line: next place. */
    finish(r: RaceRow) {
      if (canFinish(r)) step(() => (r.place = highest.value + 1))
    },
    /** Any place, with the boats in the way making room. */
    move(r: RaceRow, to: number) {
      if (to >= 1 && to <= fleet.value) step(() => setPlaces(moveFinish(places(), indexOf(r), to)))
    },
    /** It didn't finish there after all: everyone behind moves up. */
    takeOut(r: RaceRow) {
      step(() => setPlaces(takeOutFinish(places(), indexOf(r))))
    },
    /** A code, or '' for none. A boat keeps the place it has. */
    give(r: RaceRow, code: RaceRow['code']) {
      step(() => {
        r.code = code
        r.assigned = ''
      })
    },
    assign(r: RaceRow, points: string) {
      step(() => (r.assigned = points))
    },
    /** Fill empty places with the next numbers after the highest one entered, top to bottom. */
    fillRemaining() {
      step(() => {
        for (const r of rows.value) if (canFinish(r)) r.place = highest.value + 1
      })
    },
    canUndo: computed(() => !!steps.value.length || !!order.value.length),
    /** Take back the last step, or the last place given if it was typed in, or before the page was reloaded. */
    undo() {
      const last = steps.value.at(-1)
      if (last && same(last.after, state())) {
        rows.value.forEach((r, i) => Object.assign(r, last.before[i]))
        steps.value = steps.value.slice(0, -1)
        return
      }
      steps.value = []
      const r = order.value.at(-1)
      if (r) r.place = ''
    },
    /** Another race is in `rows` now. */
    forget() {
      steps.value = []
    },
  }
}

export type Finishing = ReturnType<typeof useFinishing>
