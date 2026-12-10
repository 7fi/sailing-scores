<script setup lang="ts">
import type { ManageRp } from '~~/shared/types/api'
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { raceRanges } from '~~/shared/utils/format'
import { parseRaceList, validateRp, type RpLineInput } from '~~/shared/validation/rp'

const { data, api } = useManageRegatta()
const route = useRoute()
const router = useRouter()

const mine = computed(() => data.value.entries.filter((e) => data.value.access.rpEntryIds.includes(e.id)))
const entryId = computed(() => {
  const q = Number(route.query.entry)
  return mine.value.some((e) => e.id === q) ? q : mine.value[0]?.id
})
const final = computed(() => data.value.regatta.status === 'final')
const divisions = computed(() => DIVISIONS.slice(0, data.value.details.divisionCount) as Division[])

const { data: rp, refresh } = await useFetch<ManageRp>(() => `${api.value}/rp/${entryId.value}`, {
  immediate: entryId.value != null,
})

interface Line {
  key: number
  sailorId: number | null
  role: 'skipper' | 'crew'
  races: string
}
let nextKey = 0
const saved = ref(false)
const lines = ref<Partial<Record<Division, Line[]>>>({})
function load() {
  const out: Partial<Record<Division, Line[]>> = {}
  for (const d of divisions.value) {
    out[d] = (rp.value?.lines[d] ?? []).map((l) => ({ key: nextKey++, sailorId: l.sailorId, role: l.role, races: raceRanges(l.races) }))
  }
  lines.value = out
}
watch(rp, load, { immediate: true })
watch(entryId, () => (saved.value = false))

const allRaces = (d: Division) => rp.value?.races[d] ?? []
const hasCrew = computed(() => rp.value?.crewCount !== 0)
function addLine(d: Division, role: 'skipper' | 'crew') {
  ;(lines.value[d] ??= []).push({ key: nextKey++, sailorId: null, role, races: raceRanges(allRaces(d)) })
}
const roleLines = (d: Division, role: 'skipper' | 'crew') => (lines.value[d] ?? []).filter((l) => l.role === role)
function removeLine(d: Division, key: number) {
  lines.value[d] = (lines.value[d] ?? []).filter((l) => l.key !== key)
}

/** Lines with a sailor chosen, as the API takes them, plus problems found on the way. */
const parsed = computed(() => {
  const errors: string[] = []
  const body: Partial<Record<Division, RpLineInput[]>> = {}
  const roster = new Map((rp.value?.roster ?? []).map((s) => [s.id, s.name]))
  for (const d of divisions.value) {
    const out: RpLineInput[] = []
    for (const l of lines.value[d] ?? []) {
      if (l.sailorId == null) continue
      const races = parseRaceList(l.races)
      if (!races) errors.push(`${d}: “${l.races}” isn't a race list. Use numbers and ranges, like 1-4, 7.`)
      else out.push({ sailorId: l.sailorId, role: l.role, races })
    }
    body[d] = out
    const problems = validateRp(out, {
      raceNumbers: allRaces(d),
      crewCount: rp.value?.crewCount ?? Number.POSITIVE_INFINITY,
      roster,
    })
    errors.push(...problems.map((p) => (divisions.value.length > 1 ? `${d}: ${p}` : p)))
  }
  return { body, errors }
})

const action = useAction()
async function save() {
  if (parsed.value.errors.length || entryId.value == null) return
  saved.value = false
  const body = { divisions: parsed.value.body }
  if (await action.run(() => $fetch(`${api.value}/rp/${entryId.value}`, { method: 'PUT', body }))) {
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

      <form v-if="rp" @submit.prevent="save">
        <SectionHeading>
          <TeamLink :team="rp.entry.team" :suffix="rp.entry.name" size="xs" class="normal-case" />
          <span class="font-normal normal-case">
            {{ rp.roster.length }} on the roster ·
            <NuxtLink :to="`/teams/${rp.entry.team.slug}/manage?season=${data.regatta.season}`">edit roster</NuxtLink>
          </span>
        </SectionHeading>
        <fieldset :disabled="final" class="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
          <section v-for="d in divisions" :key="d" class="rounded border border-slate-200 bg-white">
            <h3 class="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-2 py-1 text-[13px] font-semibold">
              <DivisionTag :division="d" /> Division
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
                <select v-model="l.sailorId" class="input min-w-0 flex-1" :aria-label="`${d} ${role}`">
                  <option :value="null">Choose sailor…</option>
                  <option v-for="s in rp.roster" :key="s.id" :value="s.id">
                    {{ s.name }}{{ s.gradYear ? ` '${String(s.gradYear).slice(2)}` : '' }}
                  </option>
                </select>
                <input v-model="l.races" class="input w-20 tabular-nums" placeholder="1-4" :aria-label="`${d} ${role} races`" />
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
          Races are numbers and ranges (1-4, 7). Change sailors partway through with a second line for the other races.
          <template v-if="rp.crewCount != null"> The boat takes {{ rp.crewCount === 0 ? 'no crew' : `${rp.crewCount} crew` }}.</template>
        </p>
        <FormErrors :errors="[...parsed.errors, ...action.errors.value]" class="mt-1" />
        <div v-if="!final" class="mt-1.5 flex items-center gap-2">
          <button type="submit" class="btn btn-primary" :disabled="action.pending.value || !!parsed.errors.length">Save RP</button>
          <span v-if="saved" class="text-[13px] text-slate-600">Saved.</span>
        </div>
      </form>
    </template>
  </div>
</template>
