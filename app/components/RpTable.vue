<script setup lang="ts">
import type { RegattaSummary, RpRow, StandingRow } from '~~/shared/types/api'
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { raceRanges } from '~~/shared/utils/format'

const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[]; rp: RpRow[] }>()

/** With one division there's nothing to tell apart. */
const multi = computed(() => props.regatta.divisionCount > 1)
const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount))

/** Races sailed in each division, so race ranges only show for sailors who missed some. */
const raceCount = computed(() => {
  const out: Partial<Record<Division, number>> = {}
  for (const r of props.rp) out[r.division] = Math.max(out[r.division] ?? 0, ...r.races)
  return out
})

const rows = computed(() =>
  props.standings.map((s) => ({
    standing: s,
    boats: divisions.value.map((d) => {
      const mine = props.rp.filter((r) => r.entryId === s.entryId && r.division === d)
      return {
        division: d,
        skippers: mine.filter((r) => r.role === 'skipper'),
        crews: mine.filter((r) => r.role === 'crew'),
      }
    }),
  })),
)

/** Singlehanded regattas have no crew column. */
const hasCrew = computed(() => props.rp.some((r) => r.role === 'crew'))
const roles = computed(() => (hasCrew.value ? (['skipper', 'crew'] as const) : (['skipper'] as const)))

const partial = (r: RpRow) => r.races.length < (raceCount.value[r.division] ?? 0)
const year = (y: number | null) => (y ? `'${String(y).slice(2)}` : '')
</script>

<template>
  <div>
    <p v-if="!rp.length" class="text-slate-500">No record of participation entered yet.</p>
    <!-- Narrow screens: a card per team, one line per division, all with names in the same places so that they read down the page. -->
    <ul v-if="rp.length" class="max-w-2xl space-y-2 xl:hidden">
      <li v-for="row in rows" :key="row.standing.entryId" class="min-w-0 rounded border border-slate-200 bg-surface text-[13px] leading-5">
        <div class="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-2 py-1">
          <span class="w-5 text-right font-semibold tabular-nums">{{ row.standing.position ?? '–' }}</span>
          <EntryLink :team="row.standing.team" :name="row.standing.entryName" :sailor="row.standing.sailor" />
        </div>
        <table class="w-full table-fixed">
          <thead class="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <tr>
              <th v-if="multi" scope="col" class="w-9 px-2 pt-1 text-left"><span class="sr-only">Division</span></th>
              <th scope="col" class="px-2 pt-1 text-left font-medium normal-case">Skipper</th>
              <th v-if="hasCrew" scope="col" class="px-2 pt-1 text-left font-medium normal-case">Crew</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="b in row.boats" :key="b.division" class="align-top">
              <th v-if="multi" scope="row" class="px-2 py-1 text-left"><DivisionTag :division="b.division" /></th>
              <td v-for="role in roles" :key="role" class="px-2 py-1">
                <div v-for="p in role === 'skipper' ? b.skippers : b.crews" :key="p.sailor.slug">
                  <NuxtLink :to="`/profile/${p.sailor.slug}`">{{ p.sailor.name }}</NuxtLink>
                  <span class="ml-1 text-xs text-slate-400">{{ year(p.sailor.gradYear) }}</span>
                  <span v-if="partial(p)" class="ml-1 text-xs text-slate-500 tabular-nums">{{ raceRanges(p.races) }}</span>
                </div>
                <span v-if="!(role === 'skipper' ? b.skippers : b.crews).length" class="text-faint">–</span>
              </td>
            </tr>
          </tbody>
        </table>
      </li>
    </ul>
    <div v-if="rp.length" class="hidden max-w-full overflow-x-auto rounded border border-slate-200 bg-surface xl:block" :class="{ 'w-fit': !multi }">
      <table class="min-w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" :rowspan="multi ? 2 : 1" class="w-8 px-1.5 py-1 text-right align-bottom">#</th>
            <th scope="col" :rowspan="multi ? 2 : 1" class="px-2 py-1 text-left align-bottom">Team</th>
            <th
              v-for="d in multi ? divisions : []"
              :key="d"
              scope="colgroup"
              :colspan="roles.length"
              class="border-l border-slate-200 px-2 pt-1 text-left"
            >
              <span class="inline-flex items-center gap-1"><DivisionTag :division="d" /> Division</span>
            </th>
            <th v-for="role in multi ? [] : roles" :key="role" scope="col" class="px-2 py-1 text-left capitalize">{{ role }}</th>
          </tr>
          <tr v-if="multi">
            <template v-for="d in divisions" :key="d">
              <th scope="col" class="border-l border-slate-200 px-2 pb-1 text-left font-medium normal-case">Skipper</th>
              <th v-if="hasCrew" scope="col" class="px-2 pb-1 text-left font-medium normal-case">Crew</th>
            </template>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="row in rows" :key="row.standing.entryId" class="align-top">
            <td class="px-1.5 py-1 text-right font-semibold tabular-nums">{{ row.standing.position ?? '–' }}</td>
            <td class="px-2 py-1 whitespace-nowrap">
              <EntryLink :team="row.standing.team" :name="row.standing.entryName" :sailor="row.standing.sailor" />
            </td>
            <template v-for="b in row.boats" :key="b.division">
              <td v-for="(role, i) in roles" :key="role" class="px-2 py-1 whitespace-nowrap" :class="{ 'border-l border-slate-100': i === 0 }">
                <div v-for="p in role === 'skipper' ? b.skippers : b.crews" :key="p.sailor.slug">
                  <NuxtLink :to="`/profile/${p.sailor.slug}`">{{ p.sailor.name }}</NuxtLink>
                  <span class="ml-1 text-xs text-slate-400">{{ year(p.sailor.gradYear) }}</span>
                  <span v-if="partial(p)" class="ml-1 text-xs text-slate-500 tabular-nums">{{ raceRanges(p.races) }}</span>
                </div>
                <span v-if="!(role === 'skipper' ? b.skippers : b.crews).length" class="text-faint">–</span>
              </td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="rp.length" class="mt-1 text-xs text-slate-500">Race numbers are shown for sailors who sailed only part of the regatta.</p>
  </div>
</template>
