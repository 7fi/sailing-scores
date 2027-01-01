<script setup lang="ts">
import type { HubEventDetails, HubPerson } from '~~/shared/types/hub'
import { movePerson, type Pair, type PairPlace, type PairSeat } from '~~/shared/utils/pairs'
import { RSVP_ANSWERS } from '~~/shared/validation/constants'
import { moveInPairs } from '~/services/hub'
import { rsvpAnswers } from '~/utils/labels'

/**
 * A practice's roster by answer, and its skipper/crew pairs. Managers drag people from the roster
 * into pairs, between them, and back out; everyone else sees the result as it changes.
 */
const props = defineProps<{ event: HubEventDetails }>()
const emit = defineEmits<{ pairs: [pairs: Pair<HubPerson>[]]; refresh: [] }>()
const { data: hub, team } = useHub()
const me = useMe()

const roster = computed(() => (props.event.everyone ? hub.value.people : props.event.roster))
const onRoster = computed(() => new Set(roster.value.map((p) => p.key)))
const canPair = computed(() => hub.value.manager && props.event.hasPairs)

// ---------------------------------------------------------------- answers
type Status = keyof typeof STATUS
/** How someone looks, and what it says next to their name in a pair. */
const STATUS = {
  going: { style: '', note: '' },
  maybe: { style: 'text-amber-700 italic', note: 'maybe' },
  none: { style: 'text-slate-500 italic', note: 'no answer' },
  not_going: { style: 'text-red-700 line-through', note: 'not going' },
  left: { style: 'text-red-700 line-through', note: 'not on the roster' },
}
function status(p: HubPerson): Status {
  if (!onRoster.value.has(p.key)) return 'left'
  return props.event.asksRsvp ? (props.event.answers[p.key] ?? 'none') : 'going'
}
const groups = computed(() => {
  if (!props.event.asksRsvp) return [{ key: 'all', label: null, people: roster.value }]
  const [going, maybe, notGoing] = RSVP_ANSWERS
  return [going, maybe, 'none' as const, notGoing]
    .map((key) => ({ key, label: key === 'none' ? 'No answer' : rsvpAnswers[key]!, people: roster.value.filter((p) => status(p) === key) }))
    .filter((g) => g.people.length)
})
/** They can't answer until they link an account to their sailor record. */
const noAccount = computed(() => roster.value.filter((p) => !p.userId).length)
const isMe = (p: HubPerson) => p.userId === me.value.user?.id

// ---------------------------------------------------------------- pairs
// A drop shows at once and saves in the background, one at a time and in order.
const moves = ref<{ person: HubPerson; to: PairPlace | null }[]>([])
const pairs = computed(() => moves.value.reduce((now, m) => movePerson(now, m.person, m.to), props.event.pairs))
const action = useAction()
async function move(person: HubPerson, to: PairPlace | null) {
  moves.value = [...moves.value, { person, to }]
  if (moves.value.length > 1) return
  await action.run(async () => {
    while (moves.value.length) {
      const [next] = moves.value
      const saved = await moveInPairs(team.value, props.event.id, { person: next!.person.key, to: next!.to })
      emit('pairs', saved.pairs)
      moves.value = moves.value.slice(1)
    }
  })
  // After a failure, the moves behind it may not make sense any more.
  moves.value = []
}

/** Which pair everyone is in, numbered as shown. */
const pairOf = computed(() => new Map(pairs.value.flatMap((p, i) => [p.skipper, p.crew].flatMap((who) => (who ? [[who.key, i + 1] as const] : [])))))
/** Coaches can be put in a pair, but usually aren't. */
const unpaired = computed(() => roster.value.filter((p) => status(p) === 'going' && p.role !== 'coach' && !pairOf.value.has(p.key)).length)
const SEATS: PairSeat[] = ['skipper', 'crew']
const NEW = 'new'
const rows = computed(() => [
  ...pairs.value.map((p, i) => ({ id: String(p.id), number: i + 1, pair: p })),
  ...(canPair.value ? [{ id: NEW, number: null, pair: { id: 0, skipper: null, crew: null } }] : []),
])
const OUT = 'out'
const root = useTemplateRef<HTMLElement>('root')
const { held, dragging, over, at, press, pick, place, cancel, blockScroll } = usePersonDrag(root, (person, where) => {
  if (where === OUT) {
    if (pairOf.value.has(person.key)) move(person, null)
    return
  }
  const [id, seat] = where.split(':') as [string, PairSeat]
  if (pairs.value.find((p) => String(p.id) === id)?.[seat]?.key === person.key) return
  move(person, { pair: id === NEW ? null : Number(id), seat })
})
/** Not someone who said they're not going, though they can still be taken out of a pair. */
const canMove = (p: HubPerson) => canPair.value && ['going', 'maybe', 'none'].includes(status(p))
const PERSON = 'cursor-grab touch-manipulation text-left select-none [-webkit-touch-callout:none] hover:underline'
</script>

<template>
  <div ref="root" class="grid items-start gap-x-6 gap-y-3" :class="{ 'sm:grid-cols-2': event.hasPairs }" @touchmove="blockScroll">
    <section v-if="event.hasPairs" class="min-w-0">
      <SectionHeading>
        Pairs <span v-if="pairs.length" class="font-normal normal-case">{{ pairs.length }}</span>
        <span v-if="canPair && pairs.length && unpaired" class="font-normal normal-case">{{ unpaired }}{{ event.asksRsvp ? ' going' : '' }} without a pair</span>
      </SectionHeading>
      <table v-if="rows.length" class="w-full table-fixed border border-slate-200 bg-surface text-ui leading-5">
        <thead class="bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="w-7 px-1.5 py-1 text-right"><span class="sr-only">Pair</span></th>
            <th scope="col" class="px-2 py-1 text-left">Skipper</th>
            <th scope="col" class="px-2 py-1 text-left">Crew</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" class="border-t border-slate-200">
            <td class="px-1.5 text-right text-xs text-slate-500 tabular-nums">{{ row.number }}</td>
            <td
              v-for="seat in SEATS"
              :key="seat"
              :data-place="canPair ? `${row.id}:${seat}` : undefined"
              class="border-l border-slate-200 px-2 py-0.5"
              :class="{ 'bg-navy-100': over === `${row.id}:${seat}`, 'bg-navy-50': held && over !== `${row.id}:${seat}` }"
            >
              <div v-if="row.pair[seat]" class="flex items-baseline gap-1">
                <template v-for="p in [row.pair[seat]!]" :key="p.key">
                  <!-- The note goes under the name when there's no room beside it. -->
                  <div class="flex min-w-0 flex-wrap items-baseline gap-x-1">
                    <button
                      v-if="canMove(p)"
                      type="button"
                      class="max-w-full truncate"
                      :class="[PERSON, STATUS[status(p)].style, { 'font-semibold': isMe(p), 'opacity-40': dragging && held?.key === p.key }]"
                      :aria-pressed="held?.key === p.key"
                      @pointerdown="(e) => press(e, p)"
                      @click="held && held.key !== p.key ? place(`${row.id}:${seat}`) : pick(p)"
                    >
                      {{ p.name }}
                    </button>
                    <span v-else class="max-w-full truncate" :class="[STATUS[status(p)].style, { 'font-semibold': isMe(p) }]">{{ p.name }}</span>
                    <span v-if="STATUS[status(p)].note" class="text-xs leading-4 text-slate-600">{{ STATUS[status(p)].note }}</span>
                  </div>
                  <button
                    v-if="canPair"
                    type="button"
                    class="ml-auto shrink-0 px-1 text-slate-400 hover:text-red-700"
                    :aria-label="`Take ${p.name} out of the pair`"
                    @click="move(p, null)"
                  >
                    ×
                  </button>
                </template>
              </div>
              <button
                v-else-if="canPair"
                type="button"
                class="block w-full text-left text-slate-400 disabled:cursor-default"
                :disabled="!held"
                :aria-label="`${row.number ? `Pair ${row.number}` : 'New pair'}: ${seat}`"
                @click="place(`${row.id}:${seat}`)"
              >
                {{ row.id === NEW ? 'New pair' : 'Empty' }}
              </button>
              <span v-else class="text-slate-400">–</span>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="text-ui text-slate-500">No pairs yet.</p>
      <p v-if="canPair" class="mt-1 text-xs text-slate-500"><span class="pointer-coarse:hidden">Drag people in from the roster, or click</span><span class="hidden pointer-coarse:inline">Tap</span> a name and then a seat. The team sees changes right away.</p>
      <FormErrors :errors="action.errors.value" class="mt-1" />
    </section>

    <section class="min-w-0" :data-place="canPair ? OUT : undefined">
      <SectionHeading>
        Roster <span class="font-normal normal-case">{{ roster.length }}</span>
      </SectionHeading>
      <div v-if="roster.length" class="rounded border border-slate-200 bg-surface px-2 py-1 text-ui leading-5" :class="{ 'bg-navy-50': over === OUT && held && pairOf.has(held.key) }">
        <div v-for="g in groups" :key="g.key" class="not-first:mt-1.5">
          <h3 v-if="g.label" class="font-semibold">
            {{ g.label }} <span class="font-normal text-slate-500 tabular-nums">{{ g.people.length }}{{ g.key === 'none' && hub.manager && noAccount && !event.reminder ? ` (${noAccount} with no account yet)` : '' }}</span>
          </h3>
          <ul class="columns-2 gap-x-4">
            <li v-for="p in g.people" :key="p.key" class="flex break-inside-avoid items-baseline gap-1">
              <button
                v-if="canMove(p)"
                type="button"
                class="min-w-0 truncate"
                :class="[PERSON, pairOf.has(p.key) ? 'text-slate-500' : 'text-navy-700', { 'font-semibold underline': held?.key === p.key }]"
                :aria-pressed="held?.key === p.key"
                @pointerdown="(e) => press(e, p)"
                @click="pick(p)"
              >
                {{ p.name }}
              </button>
              <NuxtLink v-else-if="p.slug" :to="`/profile/${p.slug}`" class="min-w-0 truncate">{{ p.name }}</NuxtLink>
              <span v-else class="min-w-0 truncate">{{ p.name }}</span>
              <span class="shrink-0 text-xs text-slate-500">{{
                canPair && pairOf.has(p.key) ? `pair ${pairOf.get(p.key)}` : (p.role ?? p.gradYear)
              }}</span>
            </li>
          </ul>
          <HubRemind v-if="g.key === 'none' && event.reminder" :event="event" :reminder="event.reminder" class="mt-1 mb-1.5" @sent="emit('refresh')" />
        </div>
      </div>
      <p v-else class="text-ui text-slate-500"><slot name="nobody">Nobody yet.</slot></p>
      <p v-if="event.everyone" class="mt-1 text-xs text-slate-500">Everyone on the team.</p>
    </section>

    <!-- The name under the pointer while dragging. -->
    <div
      v-if="held && dragging"
      class="pointer-events-none fixed z-[1200] rounded border border-navy-500 bg-surface px-2 py-0.5 text-ui shadow-md"
      :style="{ left: `${at.x + 10}px`, top: `${at.y - 12}px` }"
    >
      {{ held.name }}
    </div>
    <p v-else-if="held" role="status" class="fixed inset-x-0 bottom-0 z-[1200] flex min-h-[var(--tabs)] flex-wrap items-center justify-center border-t border-brand-strong bg-brand px-3 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] text-center text-ui text-white">
      Choose a seat for {{ held.name }}. <button type="button" class="ml-2 underline" @click="cancel">Cancel</button>
    </p>
  </div>
</template>
