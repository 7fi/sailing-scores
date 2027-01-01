<script setup lang="ts">
import { ROTATION_STYLES, canHaveTwoFleets, compareSails, postedColors, type Rotation, type RotationStyle, type SailColors, type TwoFleets } from '~~/shared/scoring/rotation'
import type { Division } from '~~/shared/scoring/types'
import { nextSails, sailRanges, sailsByColor, typedSails } from '~~/shared/utils/sailColors'
import { validateRotation } from '~~/shared/validation/rotation'
import { saveRotation } from '~/services/scoring'

/**
 * The sail rotation: how teams move between boats, and the boat each team starts in. Scorers
 * record finishes by sail on the Races tab, which looks the teams up from this.
 */
const { data, key, base, refresh } = useManageRegatta()
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const final = computed(() => data.value.regatta.status === 'final')
const combined = computed(() => data.value.details.scoring === 'combined')
const divisions = computed(() => data.value.rotation.divisions.map((d) => d.division))
const entries = computed(() => data.value.entries)

const styleLabels: Record<RotationStyle, string> = {
  standard: 'Standard: up one sail',
  swap: 'Direct swap: even sails up, odd sails down',
  none: 'None: teams keep their boats',
}

// ---------------------------------------------------------------- draft
interface Draft {
  style: RotationStyle
  racesPerSet: number
  /** The divisions share one set of sails, have a first sail each, or a fleet of boats each that they switch between (not offered in combined scoring). */
  boats: 'shared' | 'apart' | 'fleets'
  fleets: { names: [string, string]; when: 'day' | 'races'; every: number | ''; after: string }
  /** sails[division][entryId] */
  sails: Record<string, Record<number, string>>
  /** Sails of one color, as typed ("1-3"). Which fleet they're in only counts with two. */
  colors: { key: number; fleet: 0 | 1; sails: string; color: string }[]
}
const draft = reactive<Draft>({ style: 'standard', racesPerSet: 2, boats: 'shared', fleets: { names: ['', ''], when: 'day', every: 2, after: '' }, sails: {}, colors: [] })
let nextKey = 0
/** "420/FJ" is what a regatta in two fleets has as its class of boat. */
function fleetNames(): [string, string] {
  const [a, b, ...rest] = (data.value.regatta.boatClass ?? '').split('/')
  return a && b && !rest.length ? [a, b] : ['FJ', '420']
}
function load() {
  const r = data.value.rotation
  draft.style = r.style
  draft.racesPerSet = r.racesPerSet
  draft.sails = Object.fromEntries(r.divisions.map((d) => [d.division, Object.fromEntries(d.sails.map((s) => [s.entryId, s.sail]))]))
  const { twoFleets: fleets } = r
  draft.boats = fleets ? 'fleets' : !combined.value && divisions.value.length > 1 && sameSails() ? 'shared' : 'apart'
  draft.fleets = {
    names: fleets ? [...fleets.names] : fleetNames(),
    when: fleets?.every ? 'races' : 'day',
    every: fleets?.every ?? 2,
    after: fleets?.after.join(', ') ?? '',
  }
  const colors = r.posted ? [postedColors(r.posted)] : (r.colors ?? [])
  draft.colors = colors.flatMap((c, i) => sailsByColor(c).map((same) => ({ key: nextKey++, fleet: i as 0 | 1, ...same })))
}
watch(data, load, { immediate: true })
/** Techscore's rotation is shown as posted until the scorer changes something. */
const posted = computed(() => data.value.rotation.source === 'techscore')

/** Whether every division gives every team the same sail. */
function sameSails() {
  const [first, ...rest] = divisions.value
  return rest.every((d) => entries.value.every((e) => draft.sails[d]?.[e.id] === draft.sails[first!]?.[e.id]))
}
/** Giving the divisions first sails of their own starts every one from the shared ones. */
function splitDivisions() {
  if (draft.boats === 'shared' || !sharedBefore.value) return
  const [first, ...rest] = divisions.value
  for (const d of rest) draft.sails[d] = { ...draft.sails[first!] }
}
/** Set before the menu changes: only leaving "shared" copies its sails over the others'. */
const sharedBefore = ref(false)
watch(() => draft.boats, (_, before) => (sharedBefore.value = before === 'shared'), { flush: 'sync' })
/** Divisions with their own column in the editor. */
const columns = computed<Division[]>(() => (draft.boats === 'shared' ? divisions.value.slice(0, 1) : divisions.value))

/** Copy division A's sails to the others when they share. */
const sailsFor = (d: Division) => (draft.boats === 'shared' ? draft.sails[divisions.value[0]!]! : draft.sails[d]!)

/** The races typed in, "8, 14". Null if that's not what they are. */
const after = computed(() => {
  const typed = draft.fleets.after.split(/[\s,]+/).filter(Boolean)
  return typed.every((t) => /^[1-9]\d?$/.test(t)) ? [...new Set(typed.map(Number))].sort((a, b) => a - b) : null
})
const twoFleets = computed<TwoFleets | null>(() => {
  const { names, when, every } = draft.fleets
  return draft.boats === 'fleets'
    ? { names: [names[0].trim(), names[1].trim()], every: when === 'races' ? Number(every) || 0 : null, after: when === 'day' ? (after.value ?? []) : [] }
    : null
})
function switchAfter(race: number) {
  draft.fleets.after = [...(after.value ?? []), race].join(', ')
}

// ---------------------------------------------------------------- colors
/** The sails there are in each fleet, or in the only one. */
const fleetSails = computed(() => {
  const of = (ds: Division[]) => [...new Set(ds.flatMap((d) => entries.value.map((e) => String(sailsFor(d)[e.id] ?? '').trim().toUpperCase())))].filter(Boolean)
  return draft.boats === 'fleets' ? divisions.value.map((d) => of([d])) : [of(divisions.value)]
})
const fleetOf = (c: Draft['colors'][number]) => (draft.boats === 'fleets' ? c.fleet : 0)
const colors = computed(() => {
  const errors: string[] = []
  const lists: SailColors[] = fleetSails.value.map(() => ({}))
  const twice = new Set<string>()
  for (const c of draft.colors) {
    if (!c.color) continue
    const list = lists[fleetOf(c)]!
    const sails = typedSails(c.sails, fleetSails.value[fleetOf(c)]!)
    if (!sails) errors.push(`The colors have “${c.sails.trim()}”, and no boat has a sail like that. Use numbers and ranges, like 1-3, 7.`)
    for (const s of sails ?? []) {
      if (list[s] && list[s] !== c.color) twice.add(s)
      list[s] = c.color
    }
  }
  if (twice.size) errors.push(`${twice.size > 1 ? 'Sails' : 'Sail'} ${sailRanges([...twice])} ${twice.size > 1 ? 'have' : 'has'} two colors.`)
  return { errors, lists: lists.some((l) => Object.keys(l).length) ? lists : null }
})
/** The sails after the last ones, as many again, for one more color. Null once every sail is in the list. */
const moreColors = computed(() => {
  const last = draft.colors.at(-1)
  const taken = (fleet: 0 | 1) => new Set(draft.colors.filter((c) => fleetOf(c) === fleet).flatMap((c) => typedSails(c.sails, fleetSails.value[fleet]!) ?? []))
  const count = last ? (typedSails(last.sails, fleetSails.value[fleetOf(last)]!)?.length ?? 0) : 0
  const left = fleetSails.value.map((sails, i) => nextSails(sails, taken(i as 0 | 1), count))
  const from = last ? fleetOf(last) : 0
  const fleet = (left[from] ? from : 1 - from) as 0 | 1
  return left[fleet] ? { fleet, sails: left[fleet] } : null
})

const input = computed(() => ({
  style: draft.style,
  racesPerSet: Number(draft.racesPerSet) || 0,
  twoFleets: twoFleets.value,
  colors: colors.value.lists,
  sails: divisions.value.flatMap((d) =>
    entries.value.map((e) => ({ entryId: e.id, division: d, sail: String(sailsFor(d)[e.id] ?? '').trim().toUpperCase() })),
  ),
}))
/** What the form held when it was loaded, to tell whether it has been changed. */
const loaded = ref('')
watch(data, () => (loaded.value = JSON.stringify(input.value)), { immediate: true })
const asPosted = computed(() => posted.value && JSON.stringify(input.value) === loaded.value)
const errors = computed(() => {
  const out: string[] = []
  const r = input.value.racesPerSet
  if (!Number.isInteger(r) || r < 1 || r > 20) out.push('Rotate every 1 to 20 races.')
  if (twoFleets.value) {
    const { names, every } = twoFleets.value
    if (names.some((n) => !n)) out.push('Name both fleets.')
    if (every != null && (!Number.isInteger(every) || every < 1 || every > 20)) out.push('Switch every 1 to 20 races.')
    if (draft.fleets.when === 'day' && !after.value) out.push('Give the races they switch after as numbers, such as 8 or 8, 14.')
  }
  if (input.value.sails.some((s) => !s.sail)) out.push('Give every team a sail.')
  else if (input.value.sails.some((s) => !/^[A-Z0-9-]{1,8}$/.test(s.sail))) out.push('Sails are up to 8 letters, numbers and dashes.')
  else out.push(...validateRotation(input.value, { entryIds: entries.value.map((e) => e.id), divisions: divisions.value, combined: combined.value }))
  out.push(...new Set(colors.value.errors))
  return out
})

/** The draft as a rotation, for the preview. */
const preview = computed<Rotation>(() => ({
  style: input.value.style,
  racesPerSet: input.value.racesPerSet || 1,
  twoFleets: twoFleets.value,
  colors: colors.value.lists,
  source: 'saved',
  divisions: divisions.value.map((d) => ({
    division: d,
    sails: input.value.sails.filter((s) => s.division === d).sort((a, b) => compareSails(a.sail, b.sail)),
  })),
}))
const shown = computed(() => (asPosted.value ? data.value.rotation : preview.value))
const lastRace = computed(() => Math.max(0, ...data.value.races.map((r) => r.number)))
const next = computed(() =>
  final.value
    ? null
    : Object.fromEntries(divisions.value.map((d) => [d, Math.max(0, ...data.value.races.filter((r) => r.division === d).map((r) => r.number)) + 1])),
)

// ---------------------------------------------------------------- helpers
/** Sails 1 to n in `order`, each division continuing after the last in combined scoring. */
function number(order: number[]) {
  columns.value.forEach((d, k) => {
    const offset = combined.value ? k * order.length : 0
    draft.sails[d] = Object.fromEntries(order.map((id, i) => [id, String(offset + i + 1)]))
  })
}
const alphabetical = () => number(entries.value.map((e) => e.id))
function shuffle() {
  const order = entries.value.map((e) => e.id)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  number(order)
}

const save = useAction()
const saved = ref(false)
async function submit() {
  saved.value = false
  if (errors.value.length) return
  if (await save.run(() => saveRotation(key.value, input.value))) {
    await refresh()
    saved.value = true
  }
}
</script>

<template>
  <div v-if="data.access.score">
    <p v-if="!entries.length" class="text-[13px] text-slate-600">
      Add teams on the <NuxtLink :to="`${base}/manage`">Details</NuxtLink> tab first.
    </p>
    <div v-else class="grid items-start gap-x-6 gap-y-4 xl:grid-cols-[auto_minmax(0,1fr)]">
      <form @submit.prevent="submit">
        <SectionHeading>
          Rotation
          <span v-if="data.rotation.source === 'default'" class="font-normal normal-case">default, not saved yet</span>
          <span v-else-if="posted" class="font-normal normal-case">from techscore</span>
        </SectionHeading>
        <fieldset :disabled="final" class="space-y-2">
          <div class="flex flex-wrap items-end gap-2">
            <div>
              <label for="rot-style" class="field-label">Style</label>
              <select id="rot-style" v-model="draft.style" class="input">
                <option v-for="s in ROTATION_STYLES" :key="s" :value="s">{{ styleLabels[s] }}</option>
              </select>
            </div>
            <div v-if="draft.style !== 'none'">
              <label for="rot-every" class="field-label">Every</label>
              <span class="inline-flex items-center gap-1 text-[13px]">
                <input id="rot-every" v-model.number="draft.racesPerSet" type="number" min="1" max="20" class="input w-14 tabular-nums" />
                {{ draft.racesPerSet === 1 ? 'race' : 'races' }}
              </span>
            </div>
          </div>
          <p v-if="posted" class="max-w-md text-xs text-slate-500">
            {{ data.rotation.posted?.description }} Saving a change here replaces techscore's rotation with this one.
          </p>
          <p v-if="!asPosted" class="max-w-md text-xs text-slate-500">{{ rotationSummary(input, entries.length) }}</p>
          <div v-if="divisions.length > 1 && !combined">
            <label for="rot-boats" class="field-label">Boats</label>
            <select id="rot-boats" v-model="draft.boats" class="input" @change="splitDivisions">
              <option value="shared">Same boats in every division</option>
              <option value="apart">Same boats, but divisions start in different ones</option>
              <option v-if="canHaveTwoFleets(divisions.length, combined)" value="fleets">Two fleets, one for each division</option>
            </select>
          </div>
          <p v-else-if="combined" class="max-w-md text-xs text-slate-500">
            Divisions race together in combined scoring, so each needs its own sails.
          </p>

          <div v-if="draft.boats === 'fleets'" class="max-w-md space-y-2 rounded border border-slate-200 bg-surface p-2">
            <div class="flex flex-wrap gap-2">
              <div v-for="(d, i) in divisions" :key="d">
                <label :for="`rot-fleet-${d}`" class="field-label">{{ d }} starts in</label>
                <input :id="`rot-fleet-${d}`" v-model="draft.fleets.names[i as 0 | 1]" maxlength="16" class="input w-28" />
              </div>
            </div>
            <div class="flex flex-wrap items-end gap-2">
              <div>
                <label for="rot-switch" class="field-label">They switch</label>
                <select id="rot-switch" v-model="draft.fleets.when" class="input">
                  <option value="day">At the end of the day</option>
                  <option value="races">Every few races</option>
                </select>
              </div>
              <div v-if="draft.fleets.when === 'races'">
                <label for="rot-switch-every" class="field-label">Every</label>
                <span class="inline-flex items-center gap-1 text-[13px]">
                  <input id="rot-switch-every" v-model.number="draft.fleets.every" type="number" min="1" max="20" class="input w-14 tabular-nums" />
                  {{ draft.fleets.every === 1 ? 'race' : 'races' }}
                </span>
              </div>
              <div v-else>
                <label for="rot-switch-after" class="field-label">After race</label>
                <span class="inline-flex items-center gap-2">
                  <input id="rot-switch-after" v-model="draft.fleets.after" maxlength="40" placeholder="8" class="input w-20 tabular-nums" />
                  <button v-if="lastRace && after && after.every((r) => r < lastRace)" type="button" class="btn-link text-[13px]" @click="switchAfter(lastRace)">After race {{ lastRace }}</button>
                </span>
              </div>
            </div>
            <p class="text-xs text-slate-500">
              <template v-if="draft.fleets.when === 'day'">Fill in the day's last race once it's sailed, before scoring the next one, and leave it empty until then. </template>
              After a switch a team goes on in the boat its other division would have moved to.
            </p>
          </div>

          <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
            <table class="text-[13px] leading-5">
              <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" class="px-2 py-1 text-left">{{ data.details.singlehanded ? 'Sailor' : 'Team' }}</th>
                  <th v-for="d in columns" :key="d" scope="col" class="px-1.5 py-1 text-left">
                    {{ twoFleets ? `${d}: first ${twoFleets.names[divisions.indexOf(d) as 0 | 1]}` : columns.length > 1 ? `First sail ${d}` : 'First sail' }}
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="e in entries" :key="e.id">
                  <td class="px-2 py-0.5 whitespace-nowrap"><EntryLink :team="e.team" :name="e.name" :sailor="e.sailor" plain /></td>
                  <td v-for="d in columns" :key="d" class="px-1.5 py-0.5">
                    <input
                      v-model="draft.sails[d]![e.id]"
                      maxlength="8"
                      class="input w-16 tabular-nums uppercase"
                      :aria-label="`First sail for ${entryText(e)}${columns.length > 1 ? ` in ${d}` : ''}`"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="!final || draft.colors.length">
            <p class="field-label">Sail colors</p>
            <ul v-if="draft.colors.length" class="mb-1 space-y-1">
              <li v-for="c in draft.colors" :key="c.key" class="flex items-center gap-1.5">
                <select v-if="twoFleets" v-model="c.fleet" class="input" aria-label="Fleet">
                  <option v-for="(name, i) in twoFleets.names" :key="i" :value="i">{{ name || `${divisions[i]}’s first` }}</option>
                </select>
                <input v-model="c.sails" maxlength="80" placeholder="All" class="input w-20 tabular-nums" aria-label="Sails" />
                <SailColorSelect v-model="c.color" :label="`Color of sails ${c.sails || 'all'}`" />
                <button type="button" class="px-1 text-slate-400 hover:text-red-700" :aria-label="`Remove the color of sails ${c.sails || 'all'}`" @click="draft.colors = draft.colors.filter((o) => o.key !== c.key)">×</button>
              </li>
            </ul>
            <button v-if="moreColors && !final" type="button" class="btn-link text-[13px]" @click="draft.colors.push({ key: nextKey++, color: '', ...moreColors })">Add a color</button>
            <p class="max-w-md text-xs text-slate-500">
              {{ draft.colors.length ? 'Sails are numbers and ranges, like 1-3, 7. Leave them empty for every sail.' : 'If the sails have different colors, sailors see theirs beside each number.' }}
            </p>
          </div>
          <FormErrors :errors="[...(asPosted ? [] : errors), ...save.errors.value]" />
          <div v-if="!final" class="flex flex-wrap items-center gap-2">
            <button type="submit" class="btn btn-primary" :disabled="save.pending.value || asPosted || !!errors.length">Save rotation</button>
            <button type="button" class="btn" @click="alphabetical">Number alphabetically</button>
            <button type="button" class="btn" @click="shuffle">Shuffle</button>
            <span v-if="saved && !save.errors.value.length" class="text-[13px] text-slate-600">Saved.</span>
          </div>
          <p v-if="lastRace" class="max-w-md text-xs text-slate-500">
            Changing the rotation changes the sails listed for races already sailed. Scores stay the same.
          </p>
        </fieldset>
      </form>

      <section class="min-w-0">
        <SectionHeading>Preview</SectionHeading>
        <RotationTable
          v-if="asPosted || !errors.length"
          :entries="entries"
          :rotation="shown"
          :races="racesToShow(lastRace, final, shown)"
          :next="next"
        />
        <p v-else class="text-[13px] text-slate-500">Fix the problems on the left to see each race's boats.</p>
      </section>
    </div>
  </div>
</template>
