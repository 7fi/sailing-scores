<script setup lang="ts">
import type { SailorResult, SailorRole } from '~~/shared/types/api'
import { dateRange, pts, raceRanges } from '~~/shared/utils/format'
import { findRegatta } from '~~/shared/utils/findRegattas'
import { sailorListOf } from '~~/shared/utils/rankings'
import { recordText } from '~~/shared/utils/teamRacing'

/**
 * A sailor's regattas, newest first, with a line for each division and role they sailed in it and what it did
 * to their rating. A click opens a row to who they sailed with and their scores. Team racing has no divisions, so
 * there it's the team's record in their races, and a regatta with one division only has a place overall. The box above it
 * (?q=) finds regattas by name, venue or partner, and rows say which venue or partner it was. On narrow screens the date and boat move under the regatta's
 * name, and the team and races columns drop out.
 */
const props = defineProps<{ results: SailorResult[]; roles: SailorRole[] }>()
/** The regatta pointed at, as "season/slug", or null. */
const emit = defineEmits<{ point: [regatta: string | null] }>()

const keyOf = (r: { season: string; slug: string }) => `${r.season}/${r.slug}`
/** Which of their ratings a boat's result shows up in. */
const listOf = (b: SailorResult) => sailorListOf(b.regatta.singlehanded ? 'singlehanded' : b.role)
const regattas = computed(() => {
  const change = new Map(props.roles.flatMap((role) => role.changes.map((c) => [`${keyOf(c.regatta)} ${role.list}`, c.points])))
  return [...Map.groupBy(props.results, (r) => keyOf(r.regatta))].map(([key, boats]) => ({
    key,
    ...boats[0]!,
    boats: boats.map((b, i) => ({
      ...b,
      // It's for the whole regatta, so the first boat in each role has it.
      change: boats.findIndex((x) => x.role === b.role) === i ? change.get(`${key} ${listOf(b)}`) : undefined,
    })),
  }))
})
const rated = computed(() => props.roles.some((r) => r.changes.length))

// ---------------------------------------------------------------- finding some of them
/** With fewer than this there's nothing to look for. */
const MANY = 6
const { input: search } = useQueryText('q')
const shown = computed(() =>
  regattas.value.flatMap((r) => {
    const found = findRegatta(r.boats, search.value)
    return found ? { ...r, foundBy: [found.venue && `at ${found.venue}`, found.partners.length && `with ${found.partners.join(', ')}`].filter(Boolean).join(' ') } : []
  }),
)

const opened = reactive(new Set<string>())
const rowId = (key: string) => `regatta-${key.replace('/', '-')}`
/** A click on a link or a hint in the row does what that does instead. */
function onClick(e: MouseEvent, key: string) {
  if ((e.target as Element).closest('a, [data-hint]')) return
  if (!opened.delete(key)) opened.add(key)
}
async function open(key: string) {
  if (!shown.value.some((r) => r.key === key)) search.value = ''
  opened.add(key)
  await nextTick()
  document.getElementById(rowId(key))?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
defineExpose({ open })
</script>

<template>
  <div>
    <div v-if="regattas.length >= MANY || search" class="mb-1.5 flex items-center gap-2 text-[13px]">
      <input v-model="search" type="search" placeholder="Find by regatta, venue or partner…" aria-label="Find regattas by name, venue or partner" class="input w-full sm:w-72" />
      <span v-if="search.trim()" class="whitespace-nowrap text-slate-500" role="status">{{ shown.length }} of {{ regattas.length }}</span>
    </div>
    <div class="max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="min-w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Regatta</th>
            <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Date</th>
            <th scope="col" class="hidden px-2 py-1 text-left md:table-cell">Team</th>
            <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Boat</th>
            <th scope="col" class="hidden px-2 py-1 text-left lg:table-cell">Races</th>
            <th scope="col" class="px-2 py-1 text-right"><span class="sm:hidden">Div</span><span class="hidden sm:inline">Division</span></th>
            <th scope="col" class="px-2 py-1 text-right">Overall</th>
            <th v-if="rated" scope="col" class="px-2 py-1 text-right"><Hint text="How many points higher or lower it made their rating, when it was first counted">Rating</Hint></th>
          </tr>
        </thead>
        <!-- A body for each regatta, so that a row and what it opens to are one thing to point at. -->
        <tbody
          v-for="r in shown"
          :key="r.key"
          class="border-t border-slate-100 hover:bg-navy-50/60"
          @pointerenter="emit('point', r.key)"
          @pointerleave="emit('point', null)"
        >
          <tr :id="rowId(r.key)" class="cursor-pointer align-top" @click="onClick($event, r.key)">
            <td class="px-2 py-1">
              <button type="button" class="flex cursor-pointer items-baseline gap-1.5 text-left" :aria-expanded="opened.has(r.key)">
                <span class="w-2 shrink-0 text-[10px] text-slate-400 transition-transform" :class="{ 'rotate-90': opened.has(r.key) }" aria-hidden="true">▶</span>
                <span class="font-medium text-navy-700">{{ r.regatta.name }}</span>
              </button>
              <span v-if="r.foundBy" class="block pl-3.5 text-xs text-slate-500">{{ r.foundBy }}</span>
              <span v-for="b in r.boats" :key="`${b.division}${b.role}`" class="block pl-3.5 text-xs text-slate-500 sm:hidden">
                {{ dateRange(r.regatta.startDate, r.regatta.startDate, true) }} · {{ b.regatta.singlehanded ? 'Singlehanded' : `${b.division ?? (b.record ? 'Team racing' : '')} ${b.role}` }}
              </span>
            </td>
            <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 sm:table-cell">{{ dateRange(r.regatta.startDate, r.regatta.startDate, true) }}</td>
            <td class="hidden px-2 py-1 whitespace-nowrap md:table-cell"><TeamLink :team="r.team" :suffix="r.regatta.singlehanded ? null : entryNumber(r.entryName)" /></td>
            <td class="hidden px-2 py-1 whitespace-nowrap sm:table-cell">
              <div v-for="b in r.boats" :key="`${b.division}${b.role}`">
                <span class="inline-flex items-center gap-1"><DivisionTag v-if="b.division" :division="b.division" /><span class="capitalize">{{ b.regatta.singlehanded ? 'singlehanded' : b.role }}</span></span>
                <span v-if="b.record" class="ml-1 text-xs text-slate-500">team racing</span>
              </div>
            </td>
            <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 tabular-nums lg:table-cell">
              <div v-for="b in r.boats" :key="`${b.division}${b.role}`">
                <span v-if="b.record">{{ b.races.length }} {{ b.races.length === 1 ? 'race' : 'races' }}</span>
                <span v-else :title="b.races.map((x) => `R${x.number}: ${pts(x.points)}`).join('\n')">{{ raceRanges(b.races.map((x) => x.number)) }}</span>
              </div>
            </td>
            <td class="px-2 py-1 text-right">
              <div v-for="b in r.boats" :key="`${b.division}${b.role}`">
                <Hint v-if="b.record" class="whitespace-nowrap tabular-nums" text="The team's record in the races they sailed">{{ recordText(b.record) }}</Hint>
                <Placement v-else-if="b.division" :position="b.divisionPosition" :of="b.regatta.entryCount" />
              </div>
            </td>
            <td class="px-2 py-1 text-right"><Placement :position="r.overallPosition" :of="r.regatta.entryCount" /></td>
            <td v-if="rated" class="px-2 py-1 text-right">
              <div v-for="b in r.boats" :key="`${b.division}${b.role}`" class="min-h-5"><RatingChange v-if="b.change != null" :points="b.change" /></div>
            </td>
          </tr>
          <tr v-if="opened.has(r.key)">
            <td :colspan="rated ? 8 : 7" class="pr-2 pb-1.5 pl-5.5">
              <!-- As wide as the table and no wider, whatever is in it: long ones scroll by themselves. -->
              <div class="w-0 min-w-full"><SailorRegattaRaces :boats="r.boats" /></div>
            </td>
          </tr>
        </tbody>
        <tbody v-if="!shown.length">
          <tr>
            <td :colspan="rated ? 8 : 7" class="px-2 py-4 text-center text-slate-500">{{ regattas.length ? 'No regattas match.' : 'No regattas sailed yet.' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
