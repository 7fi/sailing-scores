<script setup lang="ts">
import { placesToSailFor } from '~~/shared/scoring/teamRanking'
import { inFlights, roundRobin } from '~~/shared/scoring/teamSchedule'
import type { TeamRaceBoat } from '~~/shared/types/api'
import { ordinal } from '~~/shared/utils/format'
import type { TeamRoundInput } from '~~/shared/validation/schemas'
import { addRound } from '~/services/teamScoring'

/** Add a round of team racing: who sails it, which places it's for, and the boats if races are sailed in flights. */
const { data, key, refresh } = useManageRegatta()
const racing = computed(() => data.value.teamRacing!)

const kinds: Record<TeamRoundInput['kind'], string> = {
  round_robin: 'Round robin',
  sail_off: 'Sail-off, to break a tie',
  races: 'Races added one by one',
}
const kind = ref<TeamRoundInput['kind']>('round_robin')
const name = ref('')
const suggestedName = computed(() => (kind.value === 'sail_off' ? 'Sail-off' : `Round ${racing.value.rounds.filter((r) => !r.sailOff).length + 1}`))

// ---------------------------------------------------------------- teams
const ranked = computed(() => data.value.standings.some((s) => s.position != null))
/** Best first once there's a ranking. */
const teams = computed(() => (ranked.value ? data.value.standings : data.value.standings.toSorted((a, b) => a.team.schoolName.localeCompare(b.team.schoolName))))
const chosen = ref<number[]>(data.value.entries.map((e) => e.id))
watch(() => data.value.entries.length, () => (chosen.value = data.value.entries.map((e) => e.id)))

/** What the scorer typed; null until they do, and then it's worked out from the teams. */
const typedFrom = ref<string | number | null>(null)
const placesFrom = computed({
  get: () => typedFrom.value ?? (kind.value === 'round_robin' && ranked.value ? placesToSailFor(chosen.value, teams.value.map((s) => s.entryId), racing.value.races) : null) ?? '',
  set: (value) => (typedFrom.value = value),
})
const placesHint = computed(() => {
  const from = Number(placesFrom.value)
  const some = kind.value !== 'races' && chosen.value.length < teams.value.length
  // Before they've raced there's no telling seeded groups, which stay apart, from pools, which don't.
  if (!from && some) return `If these teams can only finish in certain places, enter the first: 1 for the top group, ${chosen.value.length + 1} for the next. Leave it empty for pools.`
  if (!from || !some) return 'Only for teams that sail for certain places, such as a final four for 1st to 4th.'
  return `They sail for ${ordinal(from)} to ${ordinal(from + chosen.value.length - 1)}, and none of them can finish outside those. Clear this if it's only more races for their records.`
})
const range = reactive({ from: 1, to: 4 })
/** Take the teams in some places of the ranking so far, to sail for those places: a gold group, then a silver one. */
function chooseRange() {
  chosen.value = teams.value.slice(range.from - 1, range.to).map((s) => s.entryId)
  typedFrom.value = null
  // On to the next group of as many, if there is one.
  if (range.to < teams.value.length) Object.assign(range, { from: range.to + 1, to: Math.min(teams.value.length, range.to * 2 - range.from + 1) })
}

// ---------------------------------------------------------------- boats
interface BoatSet {
  sails: string
  color: string
}
const COLORS = { Red: '#dc2626', Blue: '#2563eb', Green: '#16a34a', Yellow: '#facc15', Orange: '#f97316', Purple: '#7c3aed', Pink: '#ec4899', White: '#ffffff', Black: '#111827' }
/** The boats of an earlier round, which are most likely the ones there are. */
const earlierSets = computed<BoatSet[]>(() => {
  const sets = racing.value.races.flatMap((r) => r.boats ?? []).map((b: TeamRaceBoat[]) => ({ sails: b.map((x) => x.sail ?? '').join(' ').trim(), color: b[0]?.color ?? '' }))
  return [...new Map(sets.map((s) => [`${s.sails}|${s.color}`, s])).values()]
})
const sets = ref<BoatSet[]>(earlierSets.value.length % 2 ? [] : earlierSets.value)
const setCount = computed({
  get: () => sets.value.length,
  set: (n) => {
    // Sails 1 to 3 are the first set, 4 to 6 the next, until the scorer says otherwise.
    sets.value = Array.from({ length: n }, (_, i) => sets.value[i] ?? earlierSets.value[i] ?? { sails: [1, 2, 3].map((s) => 3 * i + s).join(' '), color: '' })
  },
})
const sailsOf = (set: BoatSet) => set.sails.trim().split(/[\s,]+/).filter(Boolean)

const preview = computed(() => {
  if (kind.value === 'races') return 'The round starts empty. Add its races one by one.'
  const races = roundRobin(chosen.value).flat()
  if (!races.length) return 'Choose at least two teams.'
  const count = `${races.length} ${races.length === 1 ? 'race' : 'races'}`
  return setCount.value ? `${count} in ${inFlights(races, setCount.value / 2).length} flights.` : `${count}.`
})
const problems = computed(() =>
  sets.value.flatMap((s, i) => ([0, 3].includes(sailsOf(s).length) ? [] : [`Give set ${i + 1} three sails, or none.`])),
)

const action = useAction()
async function add() {
  const body: TeamRoundInput = {
    name: name.value.trim() || suggestedName.value,
    kind: kind.value,
    entryIds: kind.value === 'races' ? [] : chosen.value,
    placesFrom: kind.value === 'sail_off' ? null : Number(placesFrom.value) || null,
    boatSets: kind.value !== 'races' && sets.value.length ? sets.value.map((s) => ({ sails: [0, 1, 2].map((i) => sailsOf(s)[i] ?? ''), color: s.color || null })) : null,
  }
  if (await action.run(() => addRound(key.value, body))) {
    name.value = ''
    typedFrom.value = null
    await refresh()
  }
}
</script>

<template>
  <form class="space-y-2 rounded border border-slate-200 bg-surface p-2 text-[13px]" @submit.prevent="add">
    <div class="flex flex-wrap gap-2">
      <div>
        <label for="round-kind" class="field-label">Round</label>
        <select id="round-kind" v-model="kind" class="input">
          <option v-for="(label, value) in kinds" :key="value" :value="value">{{ label }}</option>
        </select>
      </div>
      <div>
        <label for="round-name" class="field-label">Name</label>
        <input id="round-name" v-model="name" maxlength="128" :placeholder="suggestedName" class="input w-40" />
      </div>
    </div>

    <fieldset v-if="kind !== 'races'" class="min-w-0">
      <legend class="field-label">Teams <span class="font-normal normal-case">{{ chosen.length }} of {{ teams.length }}</span></legend>
      <div class="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" class="btn-link" @click="chosen = teams.map((s) => s.entryId)">All</button>
        <button type="button" class="btn-link" @click="chosen = []">None</button>
        <span v-if="ranked && teams.length > 2" class="inline-flex items-center gap-1">
          Places
          <input v-model.number="range.from" type="number" min="1" :max="teams.length" aria-label="From place" class="input w-12 tabular-nums" />
          to
          <input v-model.number="range.to" type="number" min="1" :max="teams.length" aria-label="To place" class="input w-12 tabular-nums" />
          <button type="button" class="btn" @click="chooseRange">Choose</button>
        </span>
      </div>
      <ul class="columns-2 gap-3">
        <li v-for="s in teams" :key="s.entryId" class="break-inside-avoid">
          <label class="flex items-center gap-1.5 py-px">
            <input v-model="chosen" type="checkbox" :value="s.entryId" class="shrink-0" />
            <span v-if="s.position" class="w-4 text-right text-xs text-slate-500 tabular-nums">{{ s.position }}</span>
            <span class="min-w-0 leading-4">{{ shortTeamName(data.standings, s.entryId) }}</span>
          </label>
        </li>
      </ul>
    </fieldset>

    <div v-if="kind !== 'sail_off'">
      <label for="round-places" class="field-label">For places from</label>
      <div class="flex items-center gap-2">
        <input id="round-places" v-model="placesFrom" type="number" min="1" :max="teams.length" placeholder="All" class="input w-16 shrink-0 tabular-nums" />
        <span class="text-xs text-slate-500">{{ placesHint }}</span>
      </div>
    </div>

    <div v-if="kind !== 'races'">
      <label for="round-sets" class="field-label">Boats</label>
      <select id="round-sets" v-model="setCount" class="input">
        <option :value="0">Don't split into flights</option>
        <option v-for="n in 8" :key="n" :value="2 * n">{{ 2 * n }} sets of three: {{ n }} {{ n === 1 ? 'race' : 'races' }} at a time</option>
      </select>
      <ul v-if="sets.length" class="mt-1 space-y-1">
        <li v-for="(set, i) in sets" :key="i" class="flex items-center gap-1.5">
          <span class="w-10 text-xs text-slate-500">Set {{ i + 1 }}</span>
          <input v-model="set.sails" maxlength="26" placeholder="Sails" class="input w-24 tabular-nums" :aria-label="`Sails of set ${i + 1}`" />
          <select v-model="set.color" class="input" :aria-label="`Color of set ${i + 1}`">
            <option value="">No color</option>
            <option v-for="(hex, label) in COLORS" :key="hex" :value="hex">{{ label }}</option>
            <option v-if="set.color && !Object.values(COLORS).includes(set.color)" :value="set.color">Other</option>
          </select>
          <span v-if="set.color" class="size-3 rounded-xs border border-slate-400/50" :style="{ background: set.color }" aria-hidden="true" />
        </li>
      </ul>
    </div>

    <FormErrors :errors="[...problems, ...action.errors.value]" />
    <div class="flex items-center gap-2">
      <button type="submit" class="btn btn-primary" :disabled="action.pending.value || !!problems.length || (kind !== 'races' && chosen.length < 2)">Add round</button>
      <span class="text-slate-500">{{ preview }}</span>
    </div>
  </form>
</template>
