<script setup lang="ts">
import { compareSails, raceSails } from '~~/shared/scoring/rotation'
import { DIVISIONS, PENALTY_CODES, REDRESS_CODES, isRedressCode, type Division, type FinishCode } from '~~/shared/scoring/types'
import { pts } from '~~/shared/utils/format'
import { isBlankFinish, raceFleetSize, validateRaceFinishes, type FinishInput } from '~~/shared/validation/finishes'
import { deleteRace as deleteRaceFinishes } from '~/services/scoring'

const { data, key, base, refresh, locked, drafts } = useManageRegatta()
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const combined = computed(() => data.value.details.scoring === 'combined')
const divisions = computed(() => DIVISIONS.slice(0, data.value.details.divisionCount) as Division[])
const multi = computed(() => divisions.value.length > 1)
/** A race's name on the page: with one division, only its number. */
const raceName = (slot: RaceSlot) => (multi.value ? raceLabel(slot) : String(slot.number))
/** Grid rows: one per division, or a single row in combined scoring (every division sails together). */
const gridRows = computed<(Division | null)[]>(() => (combined.value ? [null] : divisions.value))

const races = computed(() => new Map(data.value.races.map((r) => [`${r.division}:${r.number}`, r])))
const raceAt = (d: Division | null, n: number) => races.value.get(`${d ?? divisions.value[0]}:${n}`)
/** What's typed in on this device for a race and not saved yet. */
const draftAt = (d: Division | null, n: number) => (locked.value ? undefined : drafts.drafts.value[raceLabel({ number: n, division: d })])
const unsaved = computed(() => (locked.value ? [] : Object.values(drafts.drafts.value).map((d) => d.value.number)))
const maxNumber = computed(() => Math.max(0, ...data.value.races.map((r) => r.number), ...unsaved.value))
/** The races in the grid, with one more to score. */
const numbers = computed(() => Array.from({ length: maxNumber.value + (locked.value ? 0 : 1) }, (_, i) => i + 1))

/** Whether a race still has to be scored: not saved, nor waiting to be. */
const isOpen = (d: Division | null, n: number) => !raceAt(d, n) && !draftAt(d, n)?.waiting
/** The first race not yet scored: A1, B1, A2, B2, … */
function firstOpenSlot(): RaceSlot {
  for (let n = 1; ; n++) for (const d of gridRows.value) if (isOpen(d, n)) return { number: n, division: d }
}
/** After saving: the same race in the next division if it's still open, else the first open race. */
function nextSlot(after: RaceSlot): RaceSlot {
  const i = gridRows.value.indexOf(after.division)
  const d = gridRows.value[i + 1]
  if (d !== undefined && isOpen(d, after.number)) return { number: after.number, division: d }
  return firstOpenSlot()
}
// The race being edited lives in the URL (?race=B3, or ?race=3 in combined scoring), so a reload
// stays on it. Without one (or with one that doesn't fit), it's the first race not yet scored.
const route = useRoute()
const raceFromUrl = computed<RaceSlot | null>(() => {
  const m = typeof route.query.race === 'string' ? /^([A-D]?)(\d{1,3})$/.exec(route.query.race) : null
  if (!m) return null
  const slot = { number: Number(m[2]), division: (m[1] || null) as Division | null }
  return gridRows.value.includes(slot.division) && slot.number >= 1 && numbers.value.includes(slot.number) ? slot : null
})
const selected = computed<RaceSlot>({
  get: () => raceFromUrl.value ?? (locked.value ? { number: 1, division: gridRows.value[0]! } : firstOpenSlot()),
  set: (slot) => {
    navigateTo({ query: { ...route.query, race: raceLabel(slot) } }, { replace: true })
  },
})
const slotTitle = (d: Division | null, n: number) => {
  const race = raceAt(d, n)
  const label = raceName({ number: n, division: d })
  if (draftAt(d, n)) return `Race ${label}: not saved yet`
  if (!race) return `Score race ${label}`
  return race.counted ? `Race ${label}` : `Race ${label}: not counted yet`
}
const isSelected = (d: Division | null, n: number) => selected.value.number === n && selected.value.division === d
const exists = computed(() => !!raceAt(selected.value.division, selected.value.number))
const draft = computed(() => draftAt(selected.value.division, selected.value.number))
/** Someone else saved this race after the user started on it, so saving would replace theirs. */
const changedSince = computed(() => !!draft.value && draft.value.base !== drafts.saved(selected.value))

// ---------------------------------------------------------------- editor rows
interface Row {
  key: string
  entryId: number
  division: Division
  entry: (typeof data.value.entries)[number]
  /** The boat this team sails in this race, from the rotation. */
  sail: string
  /** v-model on a number input gives numbers once typed in, strings when empty. */
  place: string | number
  code: FinishCode | ''
  assigned: string | number
  points: number | null
}
const rows = ref<Row[]>([])
/** The "Sail finished" box and its message. */
const sailBox = ref('')
const sailError = ref('')
const submitted = ref(false)
/** The race in `rows`. */
let loaded: RaceSlot = selected.value
/** Fill in the race: what's saved, or what was typed in on this device since. */
function load() {
  const { number, division } = (loaded = selected.value)
  const shown = division ? [division] : divisions.value
  const finishes = new Map(
    data.value.finishes.filter((f) => f.number === number).map((f) => [`${f.division}:${f.entryId}`, f]),
  )
  const typed = draft.value && new Map(draft.value.value.finishes.map((f) => [`${f.division}:${f.entryId}`, f]))
  const sails = raceSails(data.value.rotation, number)
  rows.value = shown.flatMap((d) =>
    data.value.entries.map((e) => {
      const key = `${d}:${e.id}`
      const f = typed ? typed.get(key) : finishes.get(key)
      return {
        key,
        entryId: e.id,
        division: d,
        entry: e,
        sail: sails.get(d)?.get(e.id) ?? '',
        place: f?.place != null ? String(f.place) : '',
        code: f?.code ?? '',
        assigned: f?.assignedPoints != null ? String(f.assignedPoints) : '',
        points: finishes.get(key)?.points ?? null,
      }
    }),
  )
  // In sail order, so the scorer can find the boat they wrote down.
  rows.value.sort((a, b) => compareSails(a.sail, b.sail) || a.division.localeCompare(b.division))
  submitted.value = false
  sailError.value = ''
}
watch([selected, data, drafts.ready], load, { immediate: true })

const toNumber = (v: string | number) => (typeof v === 'number' ? v : v.trim() === '' ? null : Number(v))
const inputs = computed<FinishInput[]>(() =>
  rows.value.map((r) => ({
    entryId: r.entryId,
    division: r.division,
    place: toNumber(r.place),
    code: r.code || null,
    assignedPoints: r.code ? toNumber(r.assigned) : null,
  })),
)
watch(inputs, (finishes) => {
  if (!locked.value && drafts.ready.value) drafts.keep(loaded, finishes)
})
function discard() {
  drafts.discard(selected.value)
  load()
}
const context = computed(() => ({
  format: combined.value ? ('combined' as const) : ('standard' as const),
  entryIds: data.value.entries.map((e) => e.id),
  divisionCount: divisions.value.length,
  divisions: selected.value.division ? [selected.value.division] : divisions.value,
}))
const fleet = computed(() => raceFleetSize(context.value))
/** Problems as you type; "enter at least one finish" waits until Save. */
const liveErrors = computed(() => {
  const errors = validateRaceFinishes(inputs.value, context.value)
  return submitted.value ? errors : errors.filter((e) => !e.startsWith('Enter at least one'))
})
const enteredCount = computed(() => inputs.value.filter((f) => !isBlankFinish(f)).length)

/** Enter in a place box moves to the next boat. */
const placeInputs: (HTMLInputElement | null)[] = []
function nextPlace(i: number) {
  placeInputs[i + 1]?.focus()
  placeInputs[i + 1]?.select()
}
// ---------------------------------------------------------------- finishing by sail
const highestPlace = () => Math.max(0, ...inputs.value.map((f) => f.place ?? 0))
const canFinish = (r: Row) => toNumber(r.place) == null && !r.code && highestPlace() < fleet.value
/** The boat that just crossed the line: next place. */
function finish(r: Row) {
  if (!canFinish(r)) return
  r.place = highestPlace() + 1
  sailError.value = ''
}
/** Take back the last place given. */
function undoLast() {
  const last = highestPlace()
  const r = rows.value.find((row) => toNumber(row.place) === last)
  if (r) r.place = ''
}
/** Sails in finishing order, to check against the scorer's sheet. */
const finishOrder = computed(() =>
  rows.value
    .map((r) => ({ r, place: toNumber(r.place) }))
    .filter((x): x is { r: Row; place: number } => x.place != null)
    .sort((a, b) => a.place - b.place)
    .map((x) => x.r),
)
/** Type a sail and press Enter: that boat finishes next. */
function finishSail() {
  const sail = sailBox.value.trim().toUpperCase()
  if (!sail) return
  const matches = rows.value.filter((r) => r.sail.toUpperCase() === sail)
  const open = matches.find(canFinish)
  if (!matches.length) sailError.value = `No boat has sail ${sail} in this race.`
  else if (!open) sailError.value = `Sail ${sail} already has a ${matches[0]!.code ? 'code' : 'place'}.`
  else {
    finish(open)
    sailError.value = ''
    sailBox.value = ''
  }
}

/** Fill empty places with the next numbers after the highest one entered, top to bottom. */
function fillRemaining() {
  let next = Math.max(0, ...inputs.value.map((f) => f.place ?? 0))
  for (const r of rows.value) if (toNumber(r.place) == null && !r.code && next < fleet.value) r.place = ++next
}

const saving = ref(false)
async function saveRace() {
  submitted.value = true
  if (liveErrors.value.length || saving.value) return
  const slot = { ...selected.value }
  saving.value = true
  const result = await drafts.save(slot, inputs.value)
  saving.value = false
  // Saved, or waiting for a connection: on to the next race, unless the user has gone to another already.
  if (result !== 'refused' && isSelected(slot.division, slot.number)) selected.value = nextSlot(slot)
}

const removal = useAction()
async function deleteRace() {
  const slot = { ...selected.value }
  if (!confirm(`Delete race ${raceName(slot)}? Its finishes and the RP for it are deleted.`)) return
  const query = slot.division ? { number: slot.number, division: slot.division } : { number: slot.number }
  if (await removal.run(() => deleteRaceFinishes(key.value, query))) {
    drafts.discard(slot)
    await refresh()
    selected.value = slot
  }
}

const codes = [...PENALTY_CODES, ...REDRESS_CODES]
</script>

<template>
  <div v-if="data.access.score">
    <p v-if="locked && !maxNumber" class="text-[13px] text-slate-600">No races sailed yet.</p>
    <p v-else-if="!data.entries.length" class="text-[13px] text-slate-600">
      Add teams on the <NuxtLink :to="`${base}/manage`">Details</NuxtLink> tab before scoring races.
    </p>
    <div v-else class="grid items-start gap-x-6 gap-y-4 xl:grid-cols-[minmax(0,1fr)_auto]">
      <div class="min-w-0">
        <SectionHeading>Races</SectionHeading>
        <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
          <table class="text-[13px] leading-5 tabular-nums">
            <tbody class="divide-y divide-slate-100">
              <tr v-for="d in gridRows" :key="d ?? 'all'">
                <th scope="row" class="bg-slate-50 px-2 py-0.5 text-left text-[11px] font-semibold text-slate-500">
                  <DivisionTag v-if="d && multi" :division="d" />
                  <span v-else>{{ multi ? 'All' : 'Race' }}</span>
                </th>
                <td v-for="n in numbers" :key="n" class="p-0">
                  <button
                    type="button"
                    class="relative block w-9 py-0.5 text-center hover:bg-navy-50"
                    :class="[
                      isSelected(d, n)
                        ? '!bg-brand font-semibold text-white'
                        : raceAt(d, n)
                          ? raceAt(d, n)!.counted
                            ? 'font-medium text-slate-900'
                            : 'text-slate-400'
                          : draftAt(d, n)
                            ? 'text-slate-600'
                            : 'text-faint',
                    ]"
                    :aria-pressed="isSelected(d, n)"
                    :title="slotTitle(d, n)"
                    @click="selected = { number: n, division: d }"
                  >
                    {{ raceAt(d, n) || draftAt(d, n) ? n : '+' }}
                    <span v-if="draftAt(d, n)" class="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                    <span v-if="draftAt(d, n)" class="sr-only">not saved yet</span>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-1 text-xs text-slate-500">
          Grey races don't count yet (PR 22(c)).<template v-if="!locked"> Choose + to score the next race.</template>
          <template v-if="unsaved.length"> A dot marks finishes that aren't saved yet.</template>
        </p>

        <form class="mt-3" @submit.prevent="saveRace">
          <SectionHeading>
            Race {{ raceName(selected) }}
            <span class="font-normal normal-case">
              {{ exists ? 'scored' : 'new' }} · places 1–{{ fleet }}{{ combined ? ' across all divisions' : '' }} · boats left
              blank score DNC
            </span>
          </SectionHeading>
          <div v-if="!locked" class="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <label for="finish-sail" class="text-[13px] text-slate-600">Sail finished</label>
            <input
              id="finish-sail"
              v-model="sailBox"
              maxlength="8"
              autocomplete="off"
              inputmode="numeric"
              placeholder="7"
              class="input w-16 tabular-nums uppercase"
              @keydown.enter.prevent="finishSail"
            />
            <span class="text-xs text-slate-500">Enter gives it the next place, or press Finish beside the boat.</span>
          </div>
          <p v-if="sailError" class="mb-1 text-[13px] text-red-700" role="alert">{{ sailError }}</p>
          <fieldset :disabled="locked" class="w-fit min-w-0 max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
            <table class="text-[13px] leading-5">
              <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th v-if="combined" scope="col" class="px-1 py-1 sm:px-1.5"><span class="sr-only">Division</span></th>
                  <th scope="col" class="px-2 py-1 text-right">Sail</th>
                  <th scope="col" class="px-2 py-1 text-left">{{ data.details.singlehanded ? 'Sailor' : 'Team' }}</th>
                  <th v-if="!locked" scope="col" class="px-1 py-1"><span class="sr-only">Finish</span></th>
                  <th scope="col" class="px-1 py-1 sm:px-1.5 text-left">Place</th>
                  <th scope="col" class="px-1 py-1 sm:px-1.5 text-left">Code</th>
                  <th scope="col" class="px-1 py-1 sm:px-1.5 text-left">
                    <Hint text="Points set by hand: for BKD, RDG or BYE instead of the average, for a penalty instead of fleet + 1"
                      ><span class="sm:hidden">Pts</span><span class="hidden sm:inline">Assigned</span></Hint
                    >
                  </th>
                  <th v-if="exists" scope="col" class="hidden px-2 py-1 text-right sm:table-cell">Pts</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="(r, i) in rows" :key="r.key">
                  <td v-if="combined" class="px-1 py-0.5 sm:px-1.5"><DivisionTag :division="r.division" /></td>
                  <td class="px-2 py-0.5 text-right font-semibold tabular-nums">{{ r.sail }}</td>
                  <td class="px-2 py-0.5 sm:whitespace-nowrap"><EntryLink :team="r.entry.team" :name="r.entry.name" :sailor="r.entry.sailor" plain stack /></td>
                  <td v-if="!locked" class="px-1 py-0.5">
                    <button
                      v-if="canFinish(r)"
                      type="button"
                      class="btn"
                      :aria-label="`Finish sail ${r.sail}, ${entryText(r.entry)}`"
                      @click="finish(r)"
                    >
                      Finish
                    </button>
                  </td>
                  <td class="px-1 py-0.5 sm:px-1.5">
                    <input
                      :ref="(el) => (placeInputs[i] = el as HTMLInputElement | null)"
                      v-model="r.place"
                      type="number"
                      min="1"
                      :max="fleet"
                      inputmode="numeric"
                      placeholder="–"
                      class="input w-14 tabular-nums"
                      :aria-label="`Place for ${entryText(r.entry)}${combined ? ` ${r.division}` : ''}`"
                      @keydown.enter.prevent="nextPlace(i)"
                    />
                  </td>
                  <td class="px-1 py-0.5 sm:px-1.5">
                    <select v-model="r.code" class="input" :aria-label="`Code for ${entryText(r.entry)}`">
                      <option value="">–</option>
                      <option v-for="c in codes" :key="c" :value="c">{{ c }}</option>
                    </select>
                  </td>
                  <td class="px-1 py-0.5 sm:px-1.5">
                    <input
                      v-if="r.code"
                      v-model="r.assigned"
                      type="number"
                      min="0.1"
                      step="0.1"
                      :placeholder="isRedressCode(r.code) ? 'avg' : 'n+1'"
                      class="input w-14 tabular-nums sm:w-16"
                      :aria-label="`Assigned points for ${entryText(r.entry)}`"
                    />
                  </td>
                  <td v-if="exists" class="hidden px-2 py-0.5 text-right text-slate-600 tabular-nums sm:table-cell">{{ pts(r.points) }}</td>
                </tr>
              </tbody>
            </table>
          </fieldset>
          <p v-if="finishOrder.length" class="mt-1 text-[13px] text-slate-600 tabular-nums">
            Finish order by sail: {{ finishOrder.map((r) => r.sail).join(' · ') }}
          </p>
          <FormErrors :errors="[...liveErrors, ...(draft?.errors ?? []), ...removal.errors.value]" class="mt-1" />
          <p v-if="changedSince && !draft?.errors" class="mt-1 text-[13px] text-amber-800">
            Someone else saved race {{ raceName(selected) }} after you started on it. Saving replaces what they entered.
          </p>
          <div v-if="!locked" class="mt-1.5 flex flex-wrap items-center gap-2">
            <button type="submit" class="btn btn-primary" :disabled="saving || !!liveErrors.length">
              {{ saving ? 'Saving…' : `Save race ${raceName(selected)}` }}
            </button>
            <button type="button" class="btn" :disabled="!finishOrder.length" @click="undoLast">Undo last finish</button>
            <button type="button" class="btn" :disabled="enteredCount === rows.length" @click="fillRemaining">Fill remaining places</button>
            <button v-if="exists" type="button" class="btn btn-danger" :disabled="saving || removal.pending.value" @click="deleteRace">
              Delete race
            </button>
            <span class="text-xs text-slate-500">Enter moves to the next boat.</span>
          </div>
          <p v-if="draft && !saving" class="mt-1 text-xs text-slate-500">
            Not saved yet. These finishes are kept on this device until you save them or
            <button type="button" class="btn-link" @click="discard">discard them</button>.
          </p>
        </form>
      </div>

      <section>
        <SectionHeading>Standings</SectionHeading>
        <StandingsTable :regatta="data.regatta" :standings="data.standings" />
      </section>
    </div>
  </div>
</template>
