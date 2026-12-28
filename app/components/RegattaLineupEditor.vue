<script setup lang="ts">
import type { HubPerson } from '~~/shared/types/hub'
import type { LineupNote, LineupSize } from '~~/shared/types/lineup'
import type { LineupPlan } from '~/composables/useLineupPlan'
import { eventDates } from '~~/shared/utils/calendar'
import { boatsOf, lineupText, placeLabel, RESERVE, seatPlace, type Place } from '~~/shared/utils/lineup'
import { troubleText } from '~~/shared/utils/planWeekend'
import { copyLineup, setLineupShape } from '~/services/hub'

/** A regatta's lineup for the team's managers: a seat for everyone who sails, and the reserves. */
const props = defineProps<{ eventId: number; year: string; off: boolean; plan: LineupPlan }>()
const { data: hub, team } = useHub()

const draft = computed(() => props.plan.draft)
const placed = computed(() => props.plan.placed)
const at = computed(() => new Map(placed.value.map((p) => [p.place, p.person])))
const placeOf = computed(() => new Map(placed.value.map((p) => [p.person.key, p.place])))
const move = (person: HubPerson, to: Place | null) => props.plan.move(person, to)
const choose = (place: Place, key: string | null) => {
  const person = key ? sailors.value.find((p) => p.key === key) : at.value.get(place)
  if (person) move(person, key ? place : null)
}

const sailors = computed(() => hub.value.people.filter((p) => p.sailorId))
const shape = computed(() => draft.value!.shape)
const teams = computed(() => [...Map.groupBy(boatsOf(shape.value), (b) => (shape.value.racing === 'singlehanded' ? 0 : b.team))].map(([n, boats]) => ({ n, boats })))
const reserves = computed(() => placed.value.filter((p) => p.place === RESERVE).map((p) => p.person))

const trouble = (p: HubPerson) =>
  troubleText({ onTeam: sailors.value.some((s) => s.key === p.key), answer: noteOf(p)?.answer ?? null, elsewhere: noteOf(p)?.elsewhere.map((e) => e.title) ?? [] })
const noteOf = (p: HubPerson): LineupNote | undefined => draft.value?.notes[p.key]
const reason = (p: HubPerson) => (noteOf(p)?.answer?.free === false && noteOf(p)!.answer!.reason) || null
/** Only worth a mention beside someone's name once others have answered. */
const unanswered = (p: HubPerson) => !noteOf(p)?.answer && known.value.unknown < sailors.value.length
/** Those with nothing in the way first, then whoever is in this lineup already, then the rest. */
const choices = computed(() => {
  const rank = (p: HubPerson) => (trouble(p) ? 2 : placeOf.value.has(p.key) ? 1 : 0)
  return sailors.value
    .map((p) => ({ p, rank: rank(p) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ p }) => {
      const here = placeOf.value.get(p.key)
      return { value: p.key, label: p.name, detail: [p.gradYear, here && `${placeLabel(here, shape.value)} now`, trouble(p) ?? (unanswered(p) ? 'no answer' : null)].filter(Boolean).join(' · ') }
    })
})
const known = computed(() => {
  const some = (test: (p: HubPerson) => boolean) => sailors.value.filter(test)
  return {
    cant: some((p) => noteOf(p)?.answer?.free === false),
    unknown: some((p) => !noteOf(p)?.answer).length,
  }
})

// ---------------------------------------------------------------- the size, and the same people as before
const action = useAction()
const SIZES: { size: LineupSize; label: string }[] = [
  { size: 'teams', label: 'Teams' },
  { size: 'divisions', label: 'Divisions' },
  { size: 'crews', label: 'Crews in each boat' },
]
const sizes = computed(() => SIZES.flatMap((s) => (draft.value?.adjustable[s.size] === undefined ? [] : [{ ...s, label: s.size === 'teams' && shape.value.racing === 'singlehanded' ? 'Boats' : s.label, most: draft.value.adjustable[s.size]!, least: s.size === 'crews' ? 0 : 1 }])))
async function resize(size: LineupSize, n: number) {
  await action.run(() => setLineupShape(team.value, props.eventId, { version: draft.value!.version, [size]: n }))
  await props.plan.refresh()
}

const copied = ref<{ leftOut: string[] } | null>(null)
async function copy(regattaId: number) {
  const from = draft.value!.earlier.find((e) => e.regattaId === regattaId)
  if (!from || (placed.value.length && !confirm(`Replace everyone here with the people from ${from.title}?`))) return
  copied.value = null
  await action.run(async () => (copied.value = await copyLineup(team.value, props.eventId, { version: draft.value!.version, regattaId })))
  await props.plan.refresh()
}

const textCopied = ref(false)
async function copyText() {
  textCopied.value = false
  if (await action.run(() => navigator.clipboard.writeText(lineupText(placed.value, shape.value)))) textCopied.value = true
}
watch(placed, () => (textCopied.value = false))

const busy = computed(() => action.pending.value || props.plan.saving || props.plan.publishing)
</script>

<template>
  <section v-if="plan.failed">
    <SectionHeading>Lineup</SectionHeading>
    <p class="text-[13px] text-red-700">Could not load the lineup. Reload the page to try again.</p>
  </section>
  <section v-else-if="draft && !(off && !placed.length && !draft.published)">
    <SectionHeading>
      Lineup
      <span class="font-normal normal-case">{{ plan.count.filled }} of {{ plan.count.seats }} {{ plan.count.seats === 1 ? 'seat' : 'seats' }}<template v-if="plan.weekend"> · {{ plan.weekend.filled }} of {{ plan.weekend.seats }} for the weekend</template></span>
    </SectionHeading>

    <div v-if="draft.earlier.length || sizes.length" class="mb-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
      <select v-if="draft.earlier.length" class="input w-56 max-w-full max-sm:h-9 max-sm:text-base" aria-label="Same people as" :disabled="busy" :value="0" @change="(e) => { const box = e.target as HTMLSelectElement; const id = Number(box.value); box.value = '0'; copy(id) }">
        <option :value="0">Same people as…</option>
        <option v-for="e in draft.earlier" :key="e.regattaId" :value="e.regattaId">{{ e.title }}, {{ eventDates(e) }}{{ e.startDate.slice(0, 4) === year ? '' : `, ${e.startDate.slice(0, 4)}` }}</option>
      </select>
      <label v-for="s in sizes" :key="s.size" class="flex items-center gap-1.5 text-slate-600">
        {{ s.label }}
        <select class="input max-sm:h-9 max-sm:text-base" :disabled="busy" :value="shape[s.size]" @change="(e) => resize(s.size, Number((e.target as HTMLSelectElement).value))">
          <option v-for="n in s.most - s.least + 1" :key="n" :value="n - 1 + s.least">{{ n - 1 + s.least }}</option>
        </select>
      </label>
    </div>

    <div class="divide-y divide-slate-200 rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <template v-for="t in teams" :key="t.n">
        <h3 v-if="shape.teams > 1 && t.n" class="bg-slate-50 px-2 text-xs font-semibold text-slate-600">Team {{ t.n }}</h3>
        <div v-for="b in t.boats" :key="`${b.team}${b.division}`" class="flex gap-2 px-2 py-1.5">
          <span v-if="shape.racing === 'team'" class="shrink-0 pt-0.5 whitespace-nowrap text-slate-600 max-sm:pt-2">Boat {{ b.division }}</span>
          <DivisionTag v-else-if="shape.divisions > 1" :division="b.division" class="mt-1 max-sm:mt-2.5" />
          <span v-else-if="shape.teams > 1" class="w-3 shrink-0 pt-0.5 text-slate-600 tabular-nums max-sm:pt-2">{{ b.team }}</span>
          <div class="grid min-w-0 flex-1 gap-x-2 gap-y-1.5" :class="shape.crews === 0 ? 'max-w-64' : 'sm:grid-cols-2'">
            <div v-for="s in b.seats" :key="s.role + s.number" class="min-w-0">
              <SearchSelect
                :model-value="at.get(seatPlace(s))?.key ?? null"
                :items="at.has(seatPlace(s)) && !sailors.some((p) => p.key === at.get(seatPlace(s))!.key) ? [{ value: at.get(seatPlace(s))!.key, label: at.get(seatPlace(s))!.name }, ...choices] : choices"
                :label="placeLabel(seatPlace(s), shape)"
                :placeholder="s.role === 'skipper' ? 'Skipper…' : 'Crew…'"
                clearable
                @update:model-value="(key) => choose(seatPlace(s), key ?? null)"
              />
              <p v-for="p in at.has(seatPlace(s)) ? [at.get(seatPlace(s))!] : []" :key="p.key" class="text-xs text-slate-500">
                {{ p.gradYear }}<template v-if="p.gradYear && (trouble(p) || unanswered(p))">{{ ' · ' }}</template>
                <span v-if="trouble(p)" class="font-medium text-amber-800">{{ trouble(p) }}</span>
                <template v-else-if="unanswered(p)">no answer yet</template>
              </p>
            </div>
          </div>
        </div>
      </template>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5">
        <span class="text-slate-600">Reserves</span>
        <span v-for="p in reserves" :key="p.key" class="inline-flex items-baseline gap-1">
          {{ p.name }}<span v-if="trouble(p)" class="text-xs font-medium text-amber-800">{{ trouble(p) }}</span>
          <button type="button" class="px-1 text-slate-400 hover:text-red-700" :aria-label="`Take ${p.name} off the reserves`" @click="move(p, null)">×</button>
        </span>
        <SearchSelect class="w-40" :items="choices.filter((c) => placeOf.get(c.value) !== RESERVE)" reset-on-pick label="Add a reserve" placeholder="Add a reserve…" @pick="(c) => choose(RESERVE, c.value)" />
      </div>
    </div>

    <p v-if="known.cant.length || known.unknown" class="mt-1 text-xs text-slate-600">
      <template v-if="known.cant.length">
        <span class="font-medium">Can't come:</span> {{ known.cant.map((p) => (reason(p) ? `${p.name} (${reason(p)})` : p.name)).join(', ') }}.{{ ' ' }}
      </template>
      <template v-if="known.unknown">{{ known.unknown }} of {{ sailors.length }} {{ known.unknown === 1 ? "hasn't" : "haven't" }} said if they can come.</template>
    </p>
    <p v-if="copied" class="mt-1 text-[13px] text-slate-600" role="status">
      Copied.<template v-if="copied.leftOut.length">{{ ' ' }}Left out, because they aren't on the team any more: {{ copied.leftOut.join(', ') }}.</template>
    </p>
    <FormErrors :errors="[...plan.errors, ...action.errors.value]" class="mt-1" />

    <button v-if="placed.length" type="button" class="btn-link mt-1.5 text-[13px]" @click="copyText">{{ textCopied ? 'Copied' : 'Copy as text' }}</button>
  </section>
</template>
