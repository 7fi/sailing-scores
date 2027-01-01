<script setup lang="ts">
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { dateRange, raceRanges, seasonName } from '~~/shared/utils/format'
import { sameLineup } from '~~/shared/utils/lastLineup'
import { inTwoBoats, lineupWarnings, parseRaceList, validateRp, type RpLineInput } from '~~/shared/validation/rp'
import { saveEntryRp, useEntryRp } from '~/services/scoring'

const { data, key, base, locked } = useManageRegatta()
if (data.value.details.singlehanded) await navigateTo(`${base.value}/manage/sailors`, { replace: true })
const route = useRoute()
const router = useRouter()

const mine = computed(() => data.value.entries.filter((e) => data.value.access.rpEntryIds.includes(e.id)))
const entryId = computed(() => {
  const q = Number(route.query.entry)
  return mine.value.some((e) => e.id === q) ? q : mine.value[0]?.id
})
const divisions = computed(() => DIVISIONS.slice(0, data.value.details.divisionCount) as Division[])

/** In team racing the "divisions" are the team's three boats, all in the same race. */
const teamRacing = computed(() => data.value.details.scoring === 'team')

const { data: rp, error, refresh } = await useEntryRp(key, entryId)

interface TypedLine {
  sailorId: number | null
  role: 'skipper' | 'crew'
  races: string
}
type Line = TypedLine & { key: number }
type Lines<T> = Partial<Record<Division, T[]>>
let nextKey = 0
const saved = ref(false)
const lines = ref<Lines<Line>>({})
const savedLines = computed(() => mapLines(rp.value?.lines ?? {}, (l) => ({ sailorId: l.sailorId, role: l.role, races: raceRanges(l.races) })))
function mapLines<T, U>(from: Lines<T>, to: (line: T) => U): Lines<U> {
  return Object.fromEntries(divisions.value.map((d) => [d, (from[d] ?? []).map(to)]))
}

// Changes are kept on this device until they're saved, team by team.
const { drafts, ready, put, remove } = useDeviceDrafts<Lines<TypedLine>>(() => `rp:${key.value.season}/${key.value.slug}`)
const draft = computed(() => (locked.value ? undefined : drafts.value[String(rp.value?.entry.id)]))
const changedSince = computed(() => !!draft.value && draft.value.base !== JSON.stringify(savedLines.value))
function load() {
  lines.value = mapLines(draft.value?.value ?? savedLines.value, (l) => ({ ...l, key: nextKey++ }))
}
watch([rp, ready], load, { immediate: true })
watch(
  lines,
  () => {
    if (!rp.value || !ready.value || locked.value) return
    const id = String(rp.value.entry.id)
    const value = mapLines(lines.value, ({ sailorId, role, races }) => ({ sailorId, role, races }))
    const base = JSON.stringify(savedLines.value)
    if (JSON.stringify(value) === base) remove(id)
    else put(id, { value, base: draft.value?.base ?? base, at: Date.now() })
  },
  { deep: true },
)
function discard() {
  remove(String(rp.value?.entry.id))
  load()
}
watch(entryId, () => (saved.value = false))

const allRaces = (d: Division) => rp.value?.races[d] ?? []
const hasCrew = computed(() => rp.value?.crewCount !== 0)
function addLine(d: Division, role: 'skipper' | 'crew') {
  ;(lines.value[d] ??= []).push({ key: nextKey++, sailorId: null, role, races: '' })
}
const roleLines = (d: Division, role: 'skipper' | 'crew') => (lines.value[d] ?? []).filter((l) => l.role === role)
function removeLine(d: Division, key: number) {
  lines.value[d] = (lines.value[d] ?? []).filter((l) => l.key !== key)
}

// ---------------------------------------------------------------- who to choose from
const choices = computed(() => [
  ...(rp.value?.roster ?? []).map((s) => ({ value: s.id, label: s.name, detail: s.gradYear ? String(s.gradYear) : undefined })),
  ...(rp.value?.others ?? []).map((s) => ({ value: s.id, label: s.name, detail: [s.gradYear, 'not on the roster'].filter(Boolean).join(' · ') })),
])
const names = computed(() => new Map(choices.value.map((s) => [s.value, s.label])))
/** Chosen, and going on the season's roster with it. */
const joining = computed(() => {
  const chosen = new Set(Object.values(lines.value).flatMap((d) => d.map((l) => l.sailorId)))
  return (rp.value?.others ?? []).filter((s) => chosen.has(s.id)).map((s) => s.name)
})

// ---------------------------------------------------------------- from the lineup, or the same as last regatta
const lastDates = computed(() => {
  const last = rp.value?.last?.regatta
  return last && dateRange(last.startDate, last.endDate, last.endDate.slice(0, 4) !== data.value.regatta.startDate.slice(0, 4))
})
const filled = ref<{ leftOut: string[]; seats: number; from: 'last' | 'lineup' } | null>(null)
watch([entryId, rp], () => (filled.value = null))
function fill(from: 'last' | 'lineup') {
  const { last, lineup, roster, others, crewCount } = rp.value!
  const typed = Object.values(lines.value).some((d) => d.some((l) => l.sailorId != null))
  if (typed && !confirm(from === 'last' ? `Replace the lineup here with the one from ${last!.regatta.name}?` : 'Replace who is here with the lineup from the team hub?')) return
  const { seats, leftOut } = sameLineup(from === 'last' ? last!.lines : lineup!.lines.map((l) => ({ ...l, races: 1 })), {
    divisions: divisions.value.filter((d) => allRaces(d).length),
    crewCount,
    // Whoever a manager put in the lineup is meant to sail, on the season's roster yet or not.
    roster: new Set((from === 'last' ? roster : [...roster, ...others]).map((s) => s.id)),
  })
  lines.value = mapLines({}, (l: Line) => l)
  for (const { division, role, sailorId } of seats) {
    addLine(division, role)
    lines.value[division]!.at(-1)!.sailorId = sailorId
  }
  filled.value = { leftOut, seats: seats.length, from }
}

/** Lines with a sailor chosen, as the API takes them, plus problems found on the way. */
const parsed = computed(() => {
  const errors: string[] = []
  const body: Partial<Record<Division, RpLineInput[]>> = {}
  const roster = names.value
  for (const d of divisions.value) {
    const out: RpLineInput[] = []
    for (const l of lines.value[d] ?? []) {
      if (l.sailorId == null) continue
      const races = parseRaceList(l.races, allRaces(d))
      if (!races) errors.push(`${divisions.value.length > 1 ? `${d}: ` : ''}“${l.races}” isn't a race list. Use numbers and ranges, like 1-4, 7, or leave it empty for every race.`)
      else out.push({ sailorId: l.sailorId, role: l.role, races })
    }
    body[d] = out
    const problems = validateRp(out, {
      raceNumbers: allRaces(d),
      crewCount: rp.value?.crewCount ?? Number.POSITIVE_INFINITY,
      roster,
      teamRacing: teamRacing.value,
    })
    errors.push(...problems.map((p) => (divisions.value.length > 1 ? `${d}: ${p}` : p)))
  }
  if (teamRacing.value) errors.push(...inTwoBoats(body, roster))
  return { body, errors }
})

/** What the lineup breaks in PR 14(b). It can still be saved, since the RP has to say who really sailed. */
const warnings = computed(() =>
  rp.value && !locked.value
    ? lineupWarnings(teamRacing.value ? { A: Object.values(parsed.value.body).flat() } : parsed.value.body, {
        roster: names.value,
        combined: data.value.details.scoring === 'combined',
        elsewhere: rp.value.elsewhere,
      })
    : [],
)
const confirmed = ref(false)
watch(() => warnings.value.join(), () => (confirmed.value = false))
const canSave = computed(() => !parsed.value.errors.length && (!warnings.value.length || confirmed.value))

const action = useAction()
async function save() {
  if (!canSave.value || entryId.value == null) return
  saved.value = false
  const id = entryId.value
  const body = { divisions: parsed.value.body, confirmed: confirmed.value }
  if (await action.run(() => saveEntryRp(key.value, id, body))) {
    remove(String(id))
    await refresh()
    saved.value = true
  }
}

const pickEntry = (id: number) => router.replace({ query: { ...route.query, entry: id } })
</script>

<template>
  <div>
    <p v-if="!mine.length" class="text-[13px] text-slate-600">None of the teams you manage are in this regatta.</p>
    <template v-else>
      <div v-if="mine.length > 1" class="mb-2 flex flex-wrap items-center gap-1.5 text-[13px]">
        <span class="field-label mb-0">Team</span>
        <select :value="entryId" class="input" aria-label="Team" @change="pickEntry(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="e in mine" :key="e.id" :value="e.id">{{ e.team.schoolName }} {{ e.name }}</option>
        </select>
      </div>

      <FormErrors v-if="error" :errors="apiErrors(error)" />
      <form v-else-if="rp" @submit.prevent="save">
        <SectionHeading>
          <TeamLink :team="rp.entry.team" :suffix="rp.entry.name" size="xs" class="normal-case" />
          <span class="font-normal normal-case">
            {{ rp.roster.length }} on the roster ·
            <NuxtLink :to="`/hub/${rp.entry.team.slug}/manage?season=${data.regatta.season}`">edit roster</NuxtLink>
          </span>
        </SectionHeading>
        <div v-if="(rp.last || rp.lineup) && !locked" class="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          <button v-if="rp.lineup" type="button" class="btn max-sm:h-9" :disabled="!Object.keys(rp.races).length" @click="fill('lineup')">From the lineup</button>
          <span v-if="rp.lineup && !rp.lineup.published" class="text-slate-600">not published</span>
          <template v-if="rp.last">
            <button type="button" class="btn max-sm:h-9" :disabled="!Object.keys(rp.races).length" @click="fill('last')">Same as last regatta</button>
            <span class="text-slate-600">{{ rp.last.regatta.name }}, {{ lastDates }}</span>
          </template>
        </div>
        <p v-if="filled" class="mb-2 text-[13px] text-slate-600" role="status">
          <template v-if="filled.seats">Filled in for every race so far, and not saved yet. Check it first.</template>
          <template v-else>Nobody from that lineup is {{ filled.from === 'last' ? "on this season's roster" : 'in a division with races yet' }}.</template>
          <template v-if="filled.seats && filled.leftOut.length"> Left out, because they aren't on {{ filled.from === 'last' ? "this season's roster" : 'the team any more' }}: {{ filled.leftOut.join(', ') }}.</template>
        </p>
        <fieldset :disabled="locked" class="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
          <section v-for="d in divisions" :key="d" class="rounded border border-slate-200 bg-surface">
            <h3 class="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-2 py-1 text-[13px] font-semibold">
              <template v-if="teamRacing">Boat {{ d }}</template>
              <template v-else-if="divisions.length > 1"><DivisionTag :division="d" /> Division</template>
              <template v-else>Who sailed</template>
              <span class="ml-auto text-xs font-normal text-slate-500">
                {{ allRaces(d).length ? `Races ${raceRanges(allRaces(d))}` : 'No races sailed yet' }}
              </span>
            </h3>
            <div v-for="role in hasCrew ? (['skipper', 'crew'] as const) : (['skipper'] as const)" :key="role" class="px-2 py-1">
              <div class="mb-0.5 flex items-center text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                {{ role === 'skipper' ? 'Skippers' : 'Crews' }}
                <button
                  type="button"
                  class="btn-link ml-auto font-medium normal-case"
                  :disabled="!allRaces(d).length"
                  @click="addLine(d, role)"
                >
                  Add {{ role }}
                </button>
              </div>
              <div v-for="l in roleLines(d, role)" :key="l.key" class="mb-1 flex items-center gap-1">
                <SearchSelect v-model="l.sailorId" :items="choices" :label="divisions.length > 1 ? `${d} ${role}` : role" placeholder="Type a name…" class="min-w-0 flex-1" />
                <input v-model="l.races" class="input tabular-nums max-sm:h-9 max-sm:text-base" :class="teamRacing ? 'w-28 sm:w-32' : 'w-20'" placeholder="All" :aria-label="`${d} ${role} races`" @change="l.races.trim() === '*' && (l.races = '')" />
                <button
                  type="button"
                  class="px-1 text-slate-400 hover:text-red-700"
                  :aria-label="`Remove ${role}`"
                  @click="removeLine(d, l.key)"
                >
                  ×
                </button>
              </div>
              <p v-if="!roleLines(d, role).length" class="text-xs text-slate-400">None</p>
            </div>
          </section>
        </fieldset>
        <p class="mt-1 text-xs text-slate-500">
          Leave races empty for every race sailed so far, or give numbers and ranges (1-4, 7). Change sailors partway through with a second line for the other races.
          <template v-if="teamRacing"> Boats A, B and C are the team's three, in any order: a pair that sails together stays in one.</template>
          <template v-if="rp.crewCount != null"> The boat takes {{ rp.crewCount === 0 ? 'no crew' : `${rp.crewCount} crew` }}.</template>
        </p>
        <p v-if="joining.length" class="mt-1 text-[13px] text-slate-600">
          {{ joining.join(', ') }} {{ joining.length === 1 ? "isn't" : "aren't" }} on the {{ seasonName(data.regatta.season) }} roster. Saving adds {{ joining.length === 1 ? 'them' : 'them all' }}.
        </p>
        <FormErrors :errors="[...parsed.errors, ...action.errors.value]" class="mt-1" />
        <div v-if="warnings.length" class="mt-1.5 rounded border border-amber-500 bg-amber-50 px-2 py-1 text-[13px]">
          <p class="font-medium">This lineup breaks the rules on substitutions, and could cost the team a DSQ in each race affected:</p>
          <ul class="list-inside list-disc">
            <li v-for="w in warnings" :key="w">{{ w }}</li>
          </ul>
          <label class="mt-1 flex items-center gap-1.5">
            <input v-model="confirmed" type="checkbox" />
            Save it anyway: this is who sailed
          </label>
        </div>
        <p v-if="changedSince" class="mt-1 text-[13px] text-amber-800">
          Someone else saved this team's RP after you started on it. Saving replaces what they entered.
        </p>
        <div v-if="!locked" class="mt-1.5 flex flex-wrap items-center gap-2">
          <button type="submit" class="btn btn-primary" :disabled="action.pending.value || !canSave">Save RP</button>
          <span v-if="draft && !action.pending.value" class="text-xs text-slate-500">
            Not saved yet. Your changes are kept on this device until you save them or
            <button type="button" class="btn-link" @click="discard">discard them</button>.
          </span>
          <span v-else-if="saved" class="text-[13px] text-slate-600">Saved.</span>
        </div>
      </form>
    </template>
  </div>
</template>
