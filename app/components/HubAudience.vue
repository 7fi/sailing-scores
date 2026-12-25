<script setup lang="ts">
import type { HubPerson } from '~~/shared/types/hub'
import type { AudienceInput } from '~~/shared/validation/schemas'
import { rankMatches } from '~~/shared/utils/match'

/** Choose who a channel or an event is for: the whole team, or some people. */
const model = defineModel<AudienceInput>({ required: true })
const props = defineProps<{
  /** "Everyone on the team" and "Only some people", in the words that fit. */
  labels: { everyone: string; some: string }
  /** People already chosen who have since left the team, so they can be kept or taken off. */
  chosen?: HubPerson[]
}>()
const { data: hub } = useHub()

const people = computed(() => {
  const known = new Set(hub.value.people.map((p) => p.key))
  return [...hub.value.people, ...(props.chosen ?? []).filter((p) => !known.has(p.key))]
})
const filter = ref('')
const shown = computed(() => {
  const found = new Set(rankMatches(people.value.map((p) => ({ ...p, label: p.name })), filter.value).map((p) => p.key))
  return people.value.filter((p) => found.has(p.key))
})
const picked = computed({
  get: () => model.value.people,
  set: (keys) => (model.value = { ...model.value, people: keys }),
})
const everyone = computed({
  get: () => model.value.everyone,
  set: (on) => (model.value = { ...model.value, everyone: on }),
})
const allShown = computed(() => shown.value.length > 0 && shown.value.every((p) => picked.value.includes(p.key)))
function toggleShown() {
  const keys = new Set(shown.value.map((p) => p.key))
  picked.value = allShown.value ? picked.value.filter((k) => !keys.has(k)) : [...new Set([...picked.value, ...keys])]
}
const name = useId()
const note = (p: HubPerson) => p.role ?? (p.gradYear ? String(p.gradYear) : null)
</script>

<template>
  <div class="text-[13px]">
    <div class="flex flex-wrap gap-x-4">
      <label class="flex items-center gap-1.5"><input v-model="everyone" type="radio" :name="name" :value="true" /> {{ labels.everyone }}</label>
      <label class="flex items-center gap-1.5"><input v-model="everyone" type="radio" :name="name" :value="false" /> {{ labels.some }}</label>
    </div>
    <div v-if="!everyone" class="mt-1.5">
      <div class="mb-1 flex items-center gap-2">
        <!-- Enter in here must not save the form around it. -->
        <input v-model="filter" type="search" placeholder="Filter people…" aria-label="Filter people" class="input w-40" @keydown.enter.prevent />
        <button type="button" class="btn-link" :disabled="!shown.length" @click="toggleShown">{{ allShown ? 'None' : 'All' }}</button>
        <span class="text-slate-500">{{ picked.length }} chosen</span>
      </div>
      <div class="max-h-64 columns-2 gap-x-2 overflow-y-auto rounded border border-slate-200 bg-surface p-1 leading-5 sm:columns-3">
        <label v-for="p in shown" :key="p.key" class="flex break-inside-avoid items-center gap-1.5 px-1 hover:bg-slate-50">
          <input v-model="picked" type="checkbox" :value="p.key" />
          <span class="truncate" :title="p.userId ? undefined : 'No account linked yet'"
            >{{ p.name }} <span v-if="note(p)" class="text-xs text-slate-500">{{ note(p) }}</span></span
          >
        </label>
        <p v-if="!shown.length" class="px-1 text-slate-500">Nobody by that name.</p>
      </div>
    </div>
  </div>
</template>
