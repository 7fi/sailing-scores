import type { HubPerson } from '~~/shared/types/hub'
import type { HubLineupDraft } from '~~/shared/types/lineup'
import { filledSeats, lineupChanges, movePlaced, RESERVE, type Place } from '~~/shared/utils/lineup'
import { moveInLineup, publishRegatta, useLineupDraft } from '~/services/hub'

/** One choice. It says what it saw, so that nothing another manager did meanwhile is undone without a word. */
interface Move {
  person: HubPerson
  to: Place | null
  from: Place | null
  instead: string | null
}

/**
 * A regatta's lineup while the team's managers work on it. Every choice shows at once and is saved in the background, one at
 * a time and in order, as a draft that only managers see until it's published. When two of them work on it, both see what the
 * other does.
 */
export function useLineupPlan(eventId: number) {
  const { team, onUpdate } = useHub()
  const { data, error, refresh } = useLineupDraft(team, eventId)
  // A failed refresh empties `data`; keep what's on screen. An answer that was overtaken by a later change is dropped.
  const latest = shallowRef<HubLineupDraft | null>(null)
  const draft = computed(() => latest.value ?? data.value ?? null)
  watch(data, (d) => {
    if (d && (!latest.value || d.version >= latest.value.version)) latest.value = d
  }, { immediate: true })
  // Any regatta's lineup matters here: who is down for another one that weekend, and how many seats that has.
  onUpdate((e) => {
    if (e.type === 'ready' || e.type === 'weekends' || e.type === 'lineup') refresh()
  })

  const moves = ref<Move[]>([])
  const placed = computed(() => moves.value.reduce((now, m) => movePlaced(now, m.person, m.to), draft.value?.placed ?? []))
  const saving = useAction()
  async function move(person: HubPerson, to: Place | null) {
    const from = placed.value.find((p) => p.person.key === person.key)?.place ?? null
    if (from === to) return
    const instead = to && to !== RESERVE ? (placed.value.find((p) => p.place === to)?.person.key ?? null) : null
    moves.value = [...moves.value, { person, to, from, instead }]
    if (moves.value.length > 1) return
    const saved = await saving.run(async () => {
      while (moves.value.length) {
        const { person: { key }, ...rest } = moves.value[0]!
        const now = await moveInLineup(team.value, eventId, { person: key, ...rest })
        latest.value = { ...draft.value!, ...now }
        moves.value = moves.value.slice(1)
      }
    })
    // After a failure, the ones behind it may not make sense any more.
    moves.value = []
    if (!saved) await refresh()
  }

  const count = computed(() => (draft.value ? filledSeats(draft.value.shape, placed.value) : { filled: 0, seats: 0 }))
  /** All there is to fill that weekend, when there's more than this regatta. */
  const weekend = computed(() => {
    const { others = [], going = false } = draft.value?.weekend ?? {}
    const all = [...others, ...(going || placed.value.length ? [count.value] : [])]
    const sum = (of: 'filled' | 'seats') => all.reduce((n, r) => n + r[of], 0)
    return others.length ? { filled: sum('filled'), seats: sum('seats') } : null
  })

  const changes = computed(() => lineupChanges(draft.value?.published?.placed ?? [], placed.value))
  const changed = computed(() => Object.values(changes.value).some((c) => c.length))
  const publishing = useAction()
  async function publish() {
    const done = await publishing.run(() => publishRegatta(team.value, eventId, draft.value!.version))
    await refresh()
    return done
  }

  // As one object, so that it can be handed to the parts of the page.
  return reactive({
    draft, failed: computed(() => !!error.value && !draft.value), placed, count, weekend, changes, changed, refresh, move, publish,
    saving: saving.pending, publishing: publishing.pending, errors: saving.errors, publishErrors: publishing.errors,
  })
}

export type LineupPlan = ReturnType<typeof useLineupPlan>
