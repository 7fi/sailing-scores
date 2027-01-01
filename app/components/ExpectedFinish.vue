<script setup lang="ts">
import type { ExpectedBoat, ExpectedFinish, RegattaSummary } from '~~/shared/types/api'
import { dayLabel } from '~~/shared/utils/format'
import { likelyWords } from '~~/shared/utils/rankings'
import type { Column } from '~/types/table'

/** Where everyone going to a regatta is likely to finish, until it starts. */
const props = defineProps<{ regatta: RegattaSummary; expected: ExpectedFinish }>()

const columns: Column<ExpectedBoat>[] = [
  { key: 'place', label: '#', sort: (b) => b.place, align: 'right', class: 'w-px' },
  { key: 'team', label: 'Team', sort: (b) => b.team.schoolName },
  // Sorted by how sure it is, surest first.
  { key: 'likely', label: 'Likely places', shortLabel: 'Likely', sort: (b) => b.worst - b.best, class: 'sm:w-72' },
  { key: 'topThree', label: 'Top 3', sort: (b) => b.topThree, firstDir: 'desc', align: 'right', class: 'w-px' },
]

/** Lines on a scale from first place to last, so they step down the table. */
const line = (b: ExpectedBoat) => {
  const at = (place: number) => Math.round(((place - 1) / (props.expected.boats.length - 1)) * 1000) / 10
  return { from: at(b.best), dot: at(b.place), to: at(b.worst) }
}
/** A second boat's "2" stays beside the name, where an entry's own name goes under it on a phone. */
const numbered = (b: ExpectedBoat) => /^\d+$/.test(b.name ?? '')
const chance = (share: number) => (share < 0.01 ? '<1%' : share > 0.99 ? '>99%' : `${Math.round(share * 100)}%`)
</script>

<template>
  <section class="max-w-2xl">
    <SectionHeading>Expected finish</SectionHeading>
    <DataTable :columns="columns" :rows="expected.boats" :row-key="(b) => b.place" :row-link="(b) => `/teams/${b.team.slug}`">
      <template #cell-place="{ row }"><span class="font-semibold tabular-nums">{{ row.place }}</span></template>
      <template #cell-team="{ row }"><span class="sm:whitespace-nowrap"><TeamLink :team="row.team" :suffix="row.name" :stack="!numbered(row)" /></span></template>
      <template #cell-likely="{ row }">
        <RankingRange :position="row.place" :best="row.best" :worst="row.worst" :line="line(row)" :title="`8 times in 10 they'd finish ${likelyWords(row)}`" />
      </template>
      <template #cell-topThree="{ row }"><span class="tabular-nums">{{ chance(row.topThree) }}</span></template>
    </DataTable>
    <p class="mt-1.5 text-xs text-slate-500">
      <template v-if="expected.open">Only the {{ expected.boats.length }} teams listed so far: {{ expected.open }} {{ expected.open === 1 ? 'berth is' : 'berths are' }} still open. </template>
      From the rankings of {{ dayLabel(expected.day) }}, without knowing who will sail.
      <NuxtLink to="/rankings/about#expected">How it's worked out</NuxtLink>
    </p>
  </section>
</template>
