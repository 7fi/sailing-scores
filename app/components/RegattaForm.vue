<script setup lang="ts">
import type { ManageOptions } from '~~/shared/types/api'
import type { RegattaInput } from '~~/shared/validation/schemas'
import { regattaTypeLabels } from '~/utils/labels'

/**
 * Regatta details, for creating one and editing it. `formatLocked` freezes scoring and
 * division count (they can't change once races are scored).
 */
const props = defineProps<{
  initial: RegattaInput
  options: ManageOptions
  submitLabel: string
  pending: boolean
  errors: string[]
  formatLocked?: boolean
  /** Teams offered first in the host list (the user's own). */
  suggestedHostIds?: number[]
}>()
const emit = defineEmits<{ submit: [value: RegattaInput] }>()

const form = reactive<RegattaInput>(structuredClone(toRaw(props.initial)))
watch(
  () => props.initial,
  (v) => Object.assign(form, structuredClone(toRaw(v))),
)

const teamById = computed(() => new Map(props.options.teams.map((t) => [t.id, t])))
const hostToAdd = ref<number | ''>('')
const hostGroups = computed(() => {
  const suggested = new Set(props.suggestedHostIds ?? [])
  const free = props.options.teams.filter((t) => !form.hostTeamIds.includes(t.id))
  const groups = new Map<string, typeof free>()
  const mine = free.filter((t) => suggested.has(t.id))
  if (mine.length) groups.set('Your teams', mine)
  for (const t of free) {
    if (suggested.has(t.id)) continue
    const key = t.conference ?? 'Other'
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  return [...groups]
})
watch(hostToAdd, (id) => {
  if (id === '') return
  form.hostTeamIds.push(id)
  hostToAdd.value = ''
})

/** Keep the end date on or after the start date while typing. */
watch(
  () => form.startDate,
  (start) => {
    if (start && (!form.endDate || form.endDate < start)) form.endDate = start
  },
)
</script>

<template>
  <form class="space-y-2" @submit.prevent="emit('submit', { ...form, hostTeamIds: [...form.hostTeamIds] })">
    <div>
      <label for="rf-name" class="field-label">Name</label>
      <input
        id="rf-name"
        v-model="form.name"
        required
        minlength="3"
        maxlength="160"
        placeholder="Fall Open Regatta"
        class="input w-full max-w-md"
      />
    </div>
    <div class="flex flex-wrap gap-2">
      <div>
        <label for="rf-start" class="field-label">Start</label>
        <input id="rf-start" v-model="form.startDate" type="date" required class="input" />
      </div>
      <div>
        <label for="rf-end" class="field-label">End</label>
        <input id="rf-end" v-model="form.endDate" type="date" required :min="form.startDate" class="input" />
      </div>
      <div>
        <label for="rf-type" class="field-label">Type</label>
        <select id="rf-type" v-model="form.type" class="input">
          <option v-for="(label, value) in regattaTypeLabels" :key="value" :value="value">{{ label }}</option>
        </select>
      </div>
      <div>
        <label for="rf-participant" class="field-label">Sailors</label>
        <select id="rf-participant" v-model="form.participant" class="input">
          <option value="coed">Coed</option>
          <option value="women">Women</option>
        </select>
      </div>
    </div>
    <div class="flex flex-wrap gap-2">
      <div>
        <label for="rf-venue" class="field-label">Venue</label>
        <select id="rf-venue" v-model="form.venueId" class="input max-w-64">
          <option :value="null">None</option>
          <option v-for="v in options.venues" :key="v.id" :value="v.id">{{ v.name }}{{ v.city ? ` (${v.city})` : '' }}</option>
        </select>
      </div>
      <div>
        <label for="rf-class" class="field-label">Boat</label>
        <select id="rf-class" v-model="form.boatClassId" class="input">
          <option :value="null">None</option>
          <option v-for="b in options.boatClasses" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
      </div>
      <div>
        <label for="rf-scoring" class="field-label">Scoring</label>
        <select id="rf-scoring" v-model="form.scoring" class="input" :disabled="formatLocked">
          <option value="standard">Standard</option>
          <option value="combined">Combined divisions</option>
        </select>
      </div>
      <div>
        <label for="rf-divisions" class="field-label">Divisions</label>
        <select id="rf-divisions" v-model="form.divisionCount" class="input" :disabled="formatLocked">
          <option v-for="n in 4" :key="n" :value="n">{{ n }}</option>
        </select>
      </div>
    </div>
    <p v-if="formatLocked" class="text-xs text-slate-500">Scoring and divisions are fixed once races are scored.</p>
    <div>
      <span class="field-label">Hosts</span>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span v-for="(id, i) in form.hostTeamIds" :key="id" class="inline-flex items-center gap-1 text-[13px]">
          <TeamLink v-if="teamById.get(id)" :team="teamById.get(id)!" plain />
          <button
            type="button"
            class="px-0.5 text-slate-400 hover:text-red-700"
            :aria-label="`Remove ${teamById.get(id)?.schoolName ?? 'host'}`"
            @click="form.hostTeamIds.splice(i, 1)"
          >
            ×
          </button>
        </span>
        <select v-model="hostToAdd" class="input max-w-64" aria-label="Add a host">
          <option value="">Add host…</option>
          <optgroup v-for="[label, teams] in hostGroups" :key="label" :label="label">
            <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.schoolName }}</option>
          </optgroup>
        </select>
      </div>
    </div>
    <FormErrors :errors="errors" />
    <button type="submit" class="btn btn-primary" :disabled="pending || !form.hostTeamIds.length">{{ submitLabel }}</button>
  </form>
</template>
