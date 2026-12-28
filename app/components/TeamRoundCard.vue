<script setup lang="ts">
import type { ManageTeamRace, ManageTeamRacing } from '~~/shared/types/api'
import { addTeamRace, deleteRound, deleteTeamRace, moveRound, orderTeamRaces, updateRound } from '~/services/teamScoring'

/** One round of a team racing regatta: its races in order, and what can be changed about those not sailed yet. */
const props = defineProps<{ round: ManageTeamRacing['rounds'][number]; races: ManageTeamRace[]; canMoveUp: boolean; canMoveDown: boolean }>()
const { data, key, base, refresh, locked } = useManageRegatta()

const nameOf = (id: number) => shortTeamName(data.value.standings, id)
const ahead = computed(() => props.races.filter((r) => !r.result))
const sailed = computed(() => props.races.length - ahead.value.length)
const flights = computed(() => props.races.some((r) => r.flight))
const summary = computed(() => {
  const { round, races } = props
  return [
    `${races.length} ${races.length === 1 ? 'race' : 'races'}`,
    sailed.value && ahead.value.length ? `${sailed.value} sailed` : null,
    races.length && !ahead.value.length ? 'all sailed' : null,
    round.placesFrom ? `for places from ${round.placesFrom}` : null,
    round.sailOff ? 'sail-off, not in the records' : null,
    round.ended ? (round.counted ? 'over, and counts' : "over, and doesn't count: too few races sailed") : null,
  ].filter(Boolean).join(' · ')
})
/** Teams put in two races of one flight, which moving races can do. */
const clashes = computed(() =>
  [...Map.groupBy(props.races.filter((r) => r.flight), (r) => r.flight!)].flatMap(([flight, races]) => {
    const ids = races.flatMap((r) => r.entryIds)
    return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].map((id) => `${nameOf(id)} is in two races of flight ${flight}.`)
  }),
)

const action = useAction()
async function change(fn: () => Promise<unknown>) {
  const ok = await action.run(fn)
  if (ok) await refresh()
  return ok
}

const editing = ref<{ name: string; placesFrom: string | number } | null>(null)
async function saveEdit() {
  const { name, placesFrom } = editing.value!
  if (await change(() => updateRound(key.value, props.round.id, { name, placesFrom: Number(placesFrom) || null, ended: props.round.ended }))) editing.value = null
}
function setEnded(ended: boolean) {
  const question = `End ${props.round.name} with ${ahead.value.length} of ${props.races.length} races not sailed? A round that isn't finished doesn't count, unless it's the first and at least 80% of it was sailed (PR 25(c), RRS D4.3).`
  if (ended && !confirm(question)) return
  const { name, placesFrom } = props.round
  change(() => updateRound(key.value, props.round.id, { name, placesFrom, ended }))
}
function removeRound() {
  if (props.races.length && !confirm(`Delete ${props.round.name} with its ${props.races.length} races?`)) return
  change(() => deleteRound(key.value, props.round.id))
}

/** Move a race among those not sailed yet. The numbers and boats stay in place, and the teams move. */
function moveTo(race: ManageTeamRace, to: number) {
  const ids = ahead.value.map((r) => r.id).filter((id) => id !== race.id)
  ids.splice(to, 0, race.id)
  change(() => orderTeamRaces(key.value, props.round.id, ids))
}
function removeRace(race: ManageTeamRace) {
  if (confirm(`Delete race ${race.number}, ${race.entryIds.map(nameOf).join(' and ')}?`)) change(() => deleteTeamRace(key.value, race.id))
}

const pair = reactive<{ one: number | null; two: number | null }>({ one: null, two: null })
async function addRace() {
  const { one, two } = pair
  if (one == null || two == null) return
  if (await change(() => addTeamRace(key.value, props.round.id, [one, two]))) Object.assign(pair, { one: null, two: null })
}
</script>

<template>
  <details :open="!!ahead.length || !races.length" class="rounded border border-slate-200 bg-surface text-[13px] leading-5">
    <summary class="cursor-pointer bg-slate-50 px-2 py-1">
      <span class="font-semibold">{{ round.name }}</span> <span class="text-xs text-slate-500">{{ summary }}</span>
    </summary>
    <div class="border-t border-slate-200">
      <div v-if="!locked" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1">
        <form v-if="editing" class="flex flex-wrap items-center gap-1.5" @submit.prevent="saveEdit">
          <input v-model="editing.name" required maxlength="128" class="input w-36" aria-label="Name of the round" />
          <label v-if="!round.sailOff" class="flex items-center gap-1.5">
            for places from <input v-model="editing.placesFrom" type="number" min="1" placeholder="All" class="input w-14 tabular-nums" />
          </label>
          <button type="submit" class="btn btn-primary" :disabled="action.pending.value">Save</button>
          <button type="button" class="btn-link" @click="editing = null">Cancel</button>
        </form>
        <template v-else>
          <button type="button" class="btn-link" @click="editing = { name: round.name, placesFrom: round.placesFrom ?? '' }">Edit</button>
          <button v-if="canMoveUp" type="button" class="btn-link" :disabled="action.pending.value" @click="change(() => moveRound(key, round.id, -1))">Move up</button>
          <button v-if="canMoveDown" type="button" class="btn-link" :disabled="action.pending.value" @click="change(() => moveRound(key, round.id, 1))">Move down</button>
          <button v-if="!round.ended && !round.sailOff && sailed && ahead.length" type="button" class="btn-link" :disabled="action.pending.value" @click="setEnded(true)">End early</button>
          <button v-if="round.ended" type="button" class="btn-link" :disabled="action.pending.value" @click="setEnded(false)">Resume</button>
          <button v-if="!sailed" type="button" class="btn-link !text-red-700" :disabled="action.pending.value" @click="removeRound">Delete</button>
        </template>
      </div>
      <FormErrors :errors="action.errors.value" class="px-2 pb-1" />
      <p v-for="c in clashes" :key="c" class="px-2 pb-1 text-amber-800">{{ c }}</p>
      <table v-if="races.length" class="w-full border-t border-slate-100">
        <thead class="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-0.5 text-right">#</th>
            <th v-if="flights" scope="col" class="px-1 py-0.5 text-right"><span class="sm:hidden" aria-hidden="true">Fl</span><span class="max-sm:sr-only">Flight</span></th>
            <th scope="col" class="px-2 py-0.5 text-left">Teams</th>
            <th scope="col" class="px-2 py-0.5 text-right"><span class="sr-only">Result or order</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="race in races" :key="race.id">
            <td class="px-2 py-0.5 text-right tabular-nums">
              <NuxtLink :to="{ path: `${base}/manage/team-races`, query: { race: race.number } }">{{ race.number }}</NuxtLink>
            </td>
            <td v-if="flights" class="px-1 py-0.5 text-right text-slate-500 tabular-nums">{{ race.flight }}</td>
            <td class="px-2 py-0.5">
              <span class="leading-4 max-sm:block" :class="{ 'font-semibold': race.result === 'team1' }">{{ nameOf(race.entryIds[0]) }}</span>
              <span class="text-slate-500 max-sm:hidden"> – </span>
              <span class="leading-4 max-sm:block" :class="{ 'font-semibold': race.result === 'team2' }">{{ nameOf(race.entryIds[1]) }}</span>
            </td>
            <td class="px-2 py-0.5 text-right whitespace-nowrap">
              <span v-if="race.result" class="text-slate-500 tabular-nums">{{ race.places.join(' / ') }}</span>
              <span v-else-if="!locked && !round.ended" class="inline-flex gap-1">
                <template v-if="ahead.length > 1">
                  <button v-if="race.id !== ahead[0]!.id" type="button" class="btn-link mr-1" :disabled="action.pending.value" :aria-label="`Sail race ${race.number} next`" @click="moveTo(race, 0)"><span class="max-sm:hidden">Sail next</span><span class="sm:hidden">Next</span></button>
                  <button type="button" class="px-1 text-slate-500 sm:px-1.5 enabled:hover:text-navy-700 disabled:text-faint" :disabled="action.pending.value || race.id === ahead[0]!.id" :aria-label="`Move race ${race.number} up`" @click="moveTo(race, ahead.indexOf(race) - 1)">↑</button>
                  <button type="button" class="px-1 text-slate-500 sm:px-1.5 enabled:hover:text-navy-700 disabled:text-faint" :disabled="action.pending.value || race.id === ahead.at(-1)!.id" :aria-label="`Move race ${race.number} down`" @click="moveTo(race, ahead.indexOf(race) + 1)">↓</button>
                </template>
                <button type="button" class="px-1 text-slate-400 hover:text-red-700 sm:px-1.5" :disabled="action.pending.value" :aria-label="`Delete race ${race.number}`" @click="removeRace(race)">×</button>
              </span>
              <span v-else class="text-slate-500">not sailed</span>
            </td>
          </tr>
        </tbody>
      </table>
      <form v-if="!locked && !round.ended" class="flex flex-wrap items-center gap-1.5 border-t border-slate-100 px-2 py-1" @submit.prevent="addRace">
        <select v-model="pair.one" class="input w-32" :aria-label="`First team of a new race in ${round.name}`">
          <option :value="null">Team…</option>
          <option v-for="e in data.entries" :key="e.id" :value="e.id">{{ nameOf(e.id) }}</option>
        </select>
        <span class="text-slate-500">–</span>
        <select v-model="pair.two" class="input w-32" :aria-label="`Second team of a new race in ${round.name}`">
          <option :value="null">Team…</option>
          <option v-for="e in data.entries.filter((x) => x.id !== pair.one)" :key="e.id" :value="e.id">{{ nameOf(e.id) }}</option>
        </select>
        <button type="submit" class="btn" :disabled="action.pending.value || pair.one == null || pair.two == null">Add race</button>
      </form>
    </div>
  </details>
</template>
