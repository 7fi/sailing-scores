<script setup lang="ts">
import type { TeamTie } from '~~/shared/scoring/teamRanking'
import { ordinal } from '~~/shared/utils/format'
import { addRound, setQualifyingPlaces, setTieOrder } from '~/services/teamScoring'

/** Ties the scorer has something to do about: sail one off, or set the order by hand. And how many teams go on from here, which decides when a tie matters. */
const emit = defineEmits<{ added: [] }>()
const { data, key, refresh, locked } = useManageRegatta()
const racing = computed(() => data.value.teamRacing!)
const names = (ids: number[]) => ids.map((id) => shortTeamName(data.value.standings, id))
/** Not those that races still to come may settle. */
const ties = computed(() => racing.value.ties.filter((t) => t.need === 'by_hand' || !t.racing))
const sailed = computed(() => racing.value.races.some((r) => r.result))

const action = useAction()
async function addSailOff(tie: TeamTie) {
  const body = { name: `Sail-off for ${ordinal(tie.place)}`, kind: 'sail_off' as const, entryIds: tie.entryIds, placesFrom: null, boatSets: null }
  if (await action.run(() => addRound(key.value, body))) {
    await refresh()
    emit('added')
  }
}
/** A sail-off between these teams that's still to be sailed. */
const isWaiting = (tie: TeamTie) =>
  racing.value.races.some((r) => !r.result && racing.value.rounds[r.round]!.sailOff && r.entryIds.every((id) => tie.entryIds.includes(id)))

// ---------------------------------------------------------------- order by hand
const ordering = ref<{ entryIds: number[]; note: string } | null>(null)
const isOrdering = (tie: TeamTie) => !!ordering.value && tie.entryIds.every((id) => ordering.value!.entryIds.includes(id))
function moveUp(i: number) {
  const ids = ordering.value!.entryIds
  ;[ids[i - 1], ids[i]] = [ids[i]!, ids[i - 1]!]
}
async function saveOrder(entryIds: number[], note: string | null, remove = false) {
  if (await action.run(() => setTieOrder(key.value, { entryIds, note, remove }))) {
    ordering.value = null
    await refresh()
  }
}

// ---------------------------------------------------------------- places that go on
const places = ref<string | number>(racing.value.qualifyingPlaces ?? '')
watch(() => racing.value.qualifyingPlaces, (n) => (places.value = n ?? ''))
async function savePlaces() {
  const n = Number(places.value) || null
  if (n === racing.value.qualifyingPlaces) return
  if (await action.run(() => setQualifyingPlaces(key.value, n))) await refresh()
}
</script>

<template>
  <section v-if="!locked || ties.length || (sailed && !racing.minimum.met)">
    <SectionHeading>Ties and qualifying</SectionHeading>
    <ul v-if="ties.length" class="mb-2 divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px]">
      <li v-for="tie in ties" :key="tie.entryIds.join()" class="px-2 py-1">
        <p>{{ tieText(tie, names(tie.entryIds)) }}</p>
        <div v-if="!locked && isOrdering(tie)" class="mt-1 space-y-1">
          <ol class="space-y-0.5">
            <li v-for="(id, i) in ordering!.entryIds" :key="id" class="flex items-center gap-2">
              <span class="w-8 text-right text-slate-500">{{ ordinal(tie.place + i) }}</span>
              {{ names([id])[0] }}
              <button v-if="i" type="button" class="btn-link" @click="moveUp(i)">Move up</button>
            </li>
          </ol>
          <div class="flex flex-wrap items-center gap-2">
            <input v-model="ordering!.note" maxlength="120" placeholder="How it was decided" aria-label="How it was decided" class="input w-56" />
            <button type="button" class="btn btn-primary" :disabled="action.pending.value" @click="saveOrder(ordering!.entryIds, ordering!.note.trim() || null)">Save order</button>
            <button type="button" class="btn-link" @click="ordering = null">Cancel</button>
          </div>
        </div>
        <p v-else-if="!locked && tie.need !== 'stands'" class="mt-0.5 flex flex-wrap gap-x-3">
          <span v-if="isWaiting(tie)" class="text-slate-500">The sail-off is waiting to be sailed.</span>
          <button v-else-if="tie.need !== 'by_hand'" type="button" class="btn-link" :disabled="action.pending.value" @click="addSailOff(tie)">Add a sail-off</button>
          <button v-if="tie.need === 'by_hand'" type="button" class="btn-link" :disabled="action.pending.value" @click="saveOrder(tie.entryIds, null, true)">
            Go back to what the rules say
          </button>
          <button v-else type="button" class="btn-link" @click="ordering = { entryIds: [...tie.entryIds], note: '' }">Set the order by hand</button>
        </p>
      </li>
    </ul>
    <p v-if="sailed && !racing.minimum.met" class="mb-2 max-w-xl text-[13px] text-slate-600">
      A regatta needs {{ racing.minimum.racesNeeded }} races and {{ racing.minimum.pairsNeeded }} pairs of teams that have met (PR 25(a)). So far it has
      {{ racing.minimum.races }} and {{ racing.minimum.pairs }}.
    </p>
    <form v-if="!locked" class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]" @submit.prevent="savePlaces">
      <label for="qualifying">Teams that go on to another round or regatta</label>
      <input id="qualifying" v-model="places" type="number" min="1" :max="data.entries.length" placeholder="None" class="input w-16 tabular-nums" @change="savePlaces" />
      <span class="text-xs text-slate-500">A tie across that line needs a sail-off, like one for the first three places.</span>
    </form>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </section>
</template>
