<script setup lang="ts">
import type { Division } from '~~/shared/scoring/types'
import type { FullScores, RegattaSummary, StandingRow } from '~~/shared/types/api'
import { DIVISIONS } from '~~/shared/scoring/types'
import { pts } from '~~/shared/utils/format'

/**
 * Every race for every boat in one table. By default each team has one line per division,
 * with the division score and the team total. `?division=A` narrows it to one division,
 * ranked by division place.
 */
const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[] } & FullScores>()

const route = useRoute()
const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount) as Division[])
const multi = computed(() => divisions.value.length > 1)
const selected = computed(() => {
  const d = route.query.division
  return typeof d === 'string' && (divisions.value as string[]).includes(d) ? (d as Division) : null
})
/** All divisions on one table, or just one. */
const combined = computed(() => multi.value && !selected.value)
const shown = computed(() => (selected.value ? [selected.value] : divisions.value))

const raceByKey = computed(() => new Map(props.races.map((r) => [`${r.division}:${r.number}`, r])))
const finishByKey = computed(() => new Map(props.finishes.map((f) => [`${f.raceId}:${f.entryId}`, f])))
const numbers = computed(() =>
  [...new Set(props.races.filter((r) => shown.value.includes(r.division)).map((r) => r.number))].sort((a, b) => a - b),
)
/** A race number is greyed out in the header when none of the shown divisions count it yet. */
const numberCounted = (n: number) => shown.value.some((d) => raceByKey.value.get(`${d}:${n}`)?.counted)

const teams = computed(() => {
  const d = selected.value
  const place = (s: StandingRow) => (d ? s.divisions[d]?.position : s.position) ?? 999
  return [...props.standings]
    .sort((a, b) => place(a) - place(b) || a.team.schoolName.localeCompare(b.team.schoolName))
    .map((s) => ({
      standing: s,
      position: d ? s.divisions[d]?.position : s.position,
      total: d ? s.divisions[d]?.points : s.points,
      lines: shown.value.map((division) => {
        const penalties = props.penalties.filter((p) => p.entryId === s.entryId && p.division === division)
        return {
          division,
          cells: numbers.value.map((n) => {
            const race = raceByKey.value.get(`${division}:${n}`)
            return { number: n, race, finish: race ? finishByKey.value.get(`${race.id}:${s.entryId}`) : undefined }
          }),
          penalties,
          penaltyTotal: penalties.reduce((sum, p) => sum + p.points, 0),
          points: s.divisions[division]?.points,
        }
      }),
    }))
})
const hasPenalties = computed(() => teams.value.some((t) => t.lines.some((l) => l.penalties.length)))
const hasUncounted = computed(() => props.races.some((r) => !r.counted && shown.value.includes(r.division)))

const filters = computed(() => [
  { label: 'All divisions', division: null as Division | null },
  ...divisions.value.map((d) => ({ label: `${d} Division`, division: d as Division | null })),
])
const td = 'py-0.5'
</script>

<template>
  <div>
    <p v-if="!races.length" class="text-slate-500">No races sailed yet.</p>
    <template v-else>
      <nav v-if="multi" class="mb-2 inline-flex overflow-hidden rounded border border-slate-300 text-[13px]" aria-label="Division">
        <NuxtLink
          v-for="f in filters"
          :key="f.label"
          :to="{ query: { ...route.query, division: f.division ?? undefined } }"
          replace
          class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline"
          :class="f.division === selected ? 'bg-navy-700 !text-white' : 'bg-white text-slate-700 hover:bg-slate-50'"
          :aria-current="f.division === selected ? 'true' : undefined"
          >{{ f.label }}</NuxtLink
        >
      </nav>

      <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-white">
        <table class="text-[13px] leading-5 tabular-nums">
          <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
            <tr>
              <th scope="col" class="w-8 px-1.5 py-1 text-right">#</th>
              <th scope="col" class="sticky left-0 z-10 bg-slate-50 px-2 py-1 text-left">Team</th>
              <th v-if="combined" scope="col" class="px-1.5 py-1 text-center"><span class="sr-only">Division</span></th>
              <th
                v-for="n in numbers"
                :key="n"
                scope="col"
                class="min-w-9 px-0.5 py-1 text-center"
                :class="{ 'text-slate-300': !numberCounted(n) }"
                :title="numberCounted(n) ? `Race ${n}` : `Race ${n}: not counted yet (PR 22(c))`"
              >
                {{ n }}
              </th>
              <th v-if="hasPenalties" scope="col" class="px-1.5 py-1 text-center">Pen</th>
              <th v-if="combined" scope="col" class="px-2 py-1 pl-3 text-right">Div</th>
              <th scope="col" class="px-2 py-1 pl-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody
            v-for="(team, ti) in teams"
            :key="team.standing.entryId"
            class="border-t border-slate-200 first-of-type:border-t-0"
          >
            <tr v-for="(line, li) in team.lines" :key="line.division" :class="ti % 2 ? 'bg-slate-50' : 'bg-white'">
              <template v-if="li === 0">
                <td :rowspan="team.lines.length" :class="td" class="px-1.5 text-right align-top font-semibold">
                  {{ team.position ?? '–' }}
                </td>
                <td
                  :rowspan="team.lines.length"
                  :class="td"
                  class="sticky left-0 z-10 bg-inherit px-2 pr-4 align-top whitespace-nowrap"
                >
                  <TeamLink :team="team.standing.team" :suffix="team.standing.entryName" />
                </td>
              </template>
              <td v-if="combined" :class="td" class="px-1.5 text-center text-[11px] font-semibold text-slate-500">
                {{ line.division }}
              </td>
              <td
                v-for="cell in line.cells"
                :key="cell.number"
                :class="[td, { 'text-slate-300': cell.race && !cell.race.counted }]"
                class="min-w-9 px-0.5 text-center whitespace-nowrap"
                :title="cell.finish?.explanation ?? undefined"
              >
                <template v-if="cell.finish">
                  <span v-if="cell.finish.code" :class="cell.race!.counted ? 'text-red-700' : ''">
                    {{ pts(cell.finish.points) }}<sup class="ml-px text-[8px] font-medium">{{ cell.finish.code }}</sup>
                  </span>
                  <span v-else :class="{ 'font-semibold': cell.finish.points === 1 }">{{ pts(cell.finish.points) }}</span>
                </template>
                <span v-else class="text-slate-300">·</span>
              </td>
              <td v-if="hasPenalties" :class="td" class="px-1.5 text-center text-red-700">
                <span
                  v-if="line.penalties.length"
                  :title="line.penalties.map((p) => `${p.type}: ${pts(p.points)}${p.comment ? ` (${p.comment})` : ''}`).join('\n')"
                  >{{ pts(line.penaltyTotal) }}<sup class="ml-px text-[9px]">{{ line.penalties.map((p) => p.type).join(',') }}</sup></span
                >
              </td>
              <td v-if="combined" :class="td" class="px-2 pl-3 text-right text-slate-600">{{ pts(line.points) || '–' }}</td>
              <td
                v-if="li === 0"
                :rowspan="team.lines.length"
                :class="td"
                class="px-2 pl-3 text-right align-top font-semibold"
              >
                {{ pts(team.total) || '–' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-1.5 text-xs text-slate-500">
        <template v-if="hasUncounted">Grey races don't count yet: only races every division has completed count (PR 22(c)). </template>
        Hover a score for details.
      </p>
    </template>
  </div>
</template>
