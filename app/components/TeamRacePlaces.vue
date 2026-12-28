<script setup lang="ts">
import { PLACES_CLASH, placesFit } from '~~/shared/scoring/teamRanking'
import { setPlaces } from '~/services/teamScoring'

/** Places the scorer gives teams, whatever the rules say. A bracket needs them: whoever wins the final is 1st, even with a worse record. */
const { data, key, refresh } = useManageRegatta()
const set = computed(() => data.value.teamRacing!.setPlaces)

const form = ref<Record<number, { place: string | number; note: string }>>({})
function load() {
  const byTeam = new Map(set.value.map((s) => [s.entryId, s]))
  form.value = Object.fromEntries(data.value.entries.map(({ id }) => [id, { place: byTeam.get(id)?.place ?? '', note: byTeam.get(id)?.note ?? '' }]))
}
// Saving a race refreshes everything, which shouldn't take away what's being typed here.
watch(() => JSON.stringify([set.value, data.value.entries.map((e) => e.id)]), load, { immediate: true })

const places = computed(() =>
  Object.entries(form.value).flatMap(([id, f]) => (Number(f.place) ? [{ entryId: Number(id), place: Number(f.place), note: f.note.trim() || null }] : [])),
)
const problems = computed(() => (placesFit(places.value, data.value.entries.length) ? [] : [PLACES_CLASH]))

const action = useAction()
async function save(list = places.value) {
  if (await action.run(() => setPlaces(key.value, { places: list }))) await refresh()
}
</script>

<template>
  <details :open="!!set.length" class="rounded border border-slate-200 bg-surface text-[13px]">
    <summary class="cursor-pointer px-2 py-1 font-medium text-slate-700 select-none">Set places by hand</summary>
    <form class="space-y-2 border-t border-slate-100 p-2" @submit.prevent="save()">
      <p class="max-w-lg text-slate-600">
        For what the records can't show, such as who won the final of a bracket. Teams left empty take the other places, in the order they're in now.
      </p>
      <table>
        <thead class="text-left text-[11px] text-slate-500">
          <tr>
            <th class="pr-2 font-semibold">Now</th>
            <th class="pr-3 font-semibold">Team</th>
            <th class="pr-2 font-semibold">Place</th>
            <th class="font-semibold">Why</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in data.standings" :key="s.entryId">
            <td class="pr-2 text-right text-slate-500 tabular-nums">{{ s.position ?? '–' }}</td>
            <td class="py-0.5 pr-3 leading-4">{{ shortTeamName(data.standings, s.entryId) }}</td>
            <td class="py-0.5 pr-2">
              <input
                v-model="form[s.entryId]!.place"
                type="number"
                min="1"
                :max="data.entries.length"
                class="input w-14 tabular-nums"
                :aria-label="`Place of ${shortTeamName(data.standings, s.entryId)}`"
              />
            </td>
            <td>
              <input
                v-model="form[s.entryId]!.note"
                maxlength="120"
                :disabled="!form[s.entryId]!.place"
                class="input w-full max-w-48 min-w-24"
                :aria-label="`Why ${shortTeamName(data.standings, s.entryId)} has that place`"
              />
            </td>
          </tr>
        </tbody>
      </table>
      <FormErrors :errors="[...problems, ...action.errors.value]" />
      <div class="flex flex-wrap items-center gap-2">
        <button type="submit" class="btn btn-primary" :disabled="action.pending.value || !!problems.length || (!places.length && !set.length)">Save places</button>
        <button v-if="set.length" type="button" class="btn-link" :disabled="action.pending.value" @click="save([])">Go back to what the rules say</button>
      </div>
    </form>
  </details>
</template>
