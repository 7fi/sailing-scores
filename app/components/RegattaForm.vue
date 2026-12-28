<script setup lang="ts">
import type { ManageOptions } from '~~/shared/types/api'
import type { RegattaInput } from '~~/shared/validation/schemas'
import { regattaTypeLabels } from '~/utils/labels'

/**
 * Regatta details, for creating one and editing it. `formatLocked` freezes the format,
 * divisions and scoring (they can't change once races are scored, or a team race has rounds).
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

/** Only fleet racing has a choice of divisions. Singlehanded has one, and the server sets team racing's. */
const format = computed({
  get: () => (form.scoring === 'team' ? 'team' : form.singlehanded ? 'singlehanded' : 'fleet'),
  set: (value) => {
    form.singlehanded = value === 'singlehanded'
    form.scoring = value === 'team' ? 'team' : 'standard'
    form.divisionCount = value === 'singlehanded' ? 1 : 2
    if (form.singlehanded && !boats.value.some((b) => b.id === form.boatClassId && b.crewCount === 0)) form.boatClassId = null
  },
})
watch(
  () => form.divisionCount,
  (n) => {
    if (n === 1 && form.scoring === 'combined') form.scoring = 'standard'
  },
)
/** Those without a crew for a singlehanded regatta, and the one it was saved with. */
const boats = computed(() => props.options.boatClasses.filter((b) => !form.singlehanded || b.crewCount === 0 || (props.initial.singlehanded && b.id === props.initial.boatClassId)))

const teamById = computed(() => new Map(props.options.teams.map((t) => [t.id, t])))
const venues = computed(() => venuePickItems(props.options.venues))
const hostChoices = computed(() =>
  teamPickItems(
    props.options.teams.filter((t) => !form.hostTeamIds.includes(t.id)),
    (t) => t.id,
  ),
)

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
        <SearchSelect
          v-model="form.venueId"
          input-id="rf-venue"
          :items="venues"
          clearable
          placeholder="Search venues…"
          class="w-64 max-w-full"
        />
      </div>
      <div>
        <label for="rf-class" class="field-label">Boat</label>
        <select id="rf-class" v-model="form.boatClassId" class="input">
          <option :value="null">None</option>
          <option v-for="b in boats" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
      </div>
      <div>
        <label for="rf-format" class="field-label">Format</label>
        <select id="rf-format" v-model="format" class="input" :disabled="formatLocked">
          <option value="fleet">Fleet racing</option>
          <option value="singlehanded">Singlehanded</option>
          <option value="team">Team racing</option>
        </select>
      </div>
      <div v-if="format === 'fleet'">
        <label for="rf-divisions" class="field-label">Divisions</label>
        <select id="rf-divisions" v-model="form.divisionCount" class="input" :disabled="formatLocked">
          <option v-for="n in 4" :key="n" :value="n">{{ n }}</option>
        </select>
      </div>
      <div v-if="format === 'fleet' && form.divisionCount > 1">
        <label for="rf-scoring" class="field-label">Scoring</label>
        <select id="rf-scoring" v-model="form.scoring" class="input" :disabled="formatLocked">
          <option value="standard">Standard</option>
          <option value="combined">Combined divisions</option>
        </select>
      </div>
    </div>
    <p v-if="form.singlehanded" class="text-xs text-slate-500">Each boat is one sailor's, and a school can enter several.</p>
    <p v-if="formatLocked" class="text-xs text-slate-500">
      {{ form.scoring === 'team' ? 'The format is fixed once there are rounds.' : 'The format is fixed once races are scored.' }}
    </p>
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
        <SearchSelect
          :items="hostChoices"
          :suggested="suggestedHostIds"
          reset-on-pick
          label="Add a host"
          placeholder="Add host…"
          class="w-56 max-w-full"
          @pick="form.hostTeamIds.push($event.value)"
        />
      </div>
    </div>
    <FormErrors :errors="errors" />
    <button type="submit" class="btn btn-primary" :disabled="pending || !form.hostTeamIds.length">{{ submitLabel }}</button>
  </form>
</template>
