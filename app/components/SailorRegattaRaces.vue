<script setup lang="ts">
import type { SailorResult } from '~~/shared/types/api'

/**
 * What a row of a sailor's regattas opens to: who they sailed with and the scores, a line for each partner.
 * The rest is in the row. From tablets up the partners share one row of race numbers, so the races stay in order.
 */
const props = defineProps<{ boats: SailorResult[] }>()

const teamRacing = computed(() => props.boats.some((b) => b.teamRaces))
const divisions = computed(() => new Set(props.boats.map((b) => b.division)).size)
const lines = computed(() =>
  props.boats.flatMap((boat) =>
    boat.lineups.map((l) => ({
      key: `${boat.division}${boat.role}${l.races[0]}`,
      /** Only when there was more than one. */
      division: divisions.value > 1 ? boat.division : null,
      partners: l.sailors,
      races: boat.races.filter((r) => l.races.includes(r.number)),
      teamRaces: (boat.teamRaces ?? []).filter((r) => l.races.includes(r.number)),
    })),
  ),
)
const numbers = computed(() => [...new Set(lines.value.flatMap((l) => l.races.map((r) => r.number)))].sort((a, b) => a - b))
const fullScores = computed(() => `/${props.boats[0]!.regatta.season}/${props.boats[0]!.regatta.slug}/full-scores`)
</script>

<template>
  <!-- Phones, where the scores go under the partner, and team racing, which has a box for each race -->
  <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1" :class="teamRacing ? 'sm:grid-cols-[minmax(14rem,auto)_minmax(0,1fr)_auto]' : 'sm:hidden'">
    <div v-for="(line, i) in lines" :key="line.key" class="col-span-full grid grid-cols-subgrid items-end">
      <p class="text-slate-600">
        <DivisionTag v-if="line.division" :division="line.division" class="mr-1" />
        <template v-if="line.partners.length">With <LineupNames :sailors="line.partners" /></template>
      </p>
      <div class="max-sm:order-1 max-sm:col-span-2">
        <SailorTeamRaces v-if="teamRacing" :racing="{ races: line.teamRaces }" />
        <RaceScores v-else :races="line.races" />
      </div>
      <NuxtLink v-if="!i" :to="fullScores">Full scores</NuxtLink>
    </div>
  </div>

  <div v-if="!teamRacing" class="flex items-end justify-between gap-4 max-sm:hidden">
    <div class="min-w-0 overflow-x-auto">
      <table class="text-center tabular-nums">
        <thead class="text-[10px] leading-3 text-slate-400">
          <tr>
            <td />
            <th v-for="n in numbers" :key="n" scope="col" class="min-w-6 px-0.5 font-normal">{{ n }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="line in lines" :key="line.key">
            <th scope="row" class="min-w-60 pr-4 text-left font-normal whitespace-nowrap text-slate-600">
              <DivisionTag v-if="line.division" :division="line.division" class="mr-1" />
              <template v-if="line.partners.length">With <LineupNames :sailors="line.partners" /></template>
            </th>
            <td v-for="n in numbers" :key="n" class="px-0.5">
              <template v-for="r in line.races" :key="r.number"><RaceScore v-if="r.number === n" :race="r" /></template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <NuxtLink :to="fullScores" class="shrink-0">Full scores</NuxtLink>
  </div>
</template>
