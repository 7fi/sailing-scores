<script setup lang="ts">
import type { SailorResult } from '~~/shared/types/api'
import { dateRange, pts, raceRanges } from '~~/shared/utils/format'
import { recordText } from '~~/shared/utils/teamRacing'

/**
 * A sailor's boats, newest first: one row per regatta, division and role. Team racing has no divisions,
 * so there it's the team's record in their races. On narrow screens the date and boat move under the
 * regatta name and the team and races columns drop out.
 */
withDefaults(defineProps<{ results: SailorResult[]; showTeam?: boolean }>(), { showTeam: true })
</script>

<template>
  <div class="max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
    <table class="min-w-full text-[13px] leading-5">
      <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th scope="col" class="px-2 py-1 text-left">Regatta</th>
          <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Date</th>
          <th v-if="showTeam" scope="col" class="hidden px-2 py-1 text-left md:table-cell">Team</th>
          <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Boat</th>
          <th scope="col" class="hidden px-2 py-1 text-left lg:table-cell">Races</th>
          <th scope="col" class="px-2 py-1 text-right"><span class="sm:hidden">Div</span><span class="hidden sm:inline">Division</span></th>
          <th scope="col" class="px-2 py-1 text-right">Overall</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <tr v-for="r in results" :key="`${r.regatta.season}/${r.regatta.slug}/${r.division}/${r.role}`" class="row">
          <td class="px-2 py-1">
            <RowLink :to="`/${r.regatta.season}/${r.regatta.slug}`" />
            <NuxtLink :to="`/${r.regatta.season}/${r.regatta.slug}`" class="font-medium">{{ r.regatta.name }}</NuxtLink>
            <span class="block text-xs text-slate-500 sm:hidden">
              {{ dateRange(r.regatta.startDate, r.regatta.startDate, true) }} · {{ r.division ?? 'Team racing' }} {{ r.role }}
            </span>
          </td>
          <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 sm:table-cell">
            {{ dateRange(r.regatta.startDate, r.regatta.startDate, true) }}
          </td>
          <td v-if="showTeam" class="hidden px-2 py-1 whitespace-nowrap md:table-cell"><TeamLink :team="r.team" :suffix="r.entryName" /></td>
          <td class="hidden px-2 py-1 whitespace-nowrap sm:table-cell">
            <span class="inline-flex items-center gap-1"><DivisionTag v-if="r.division" :division="r.division" /><span class="capitalize">{{ r.role }}</span></span>
            <span v-if="r.record" class="ml-1 text-xs text-slate-500">team racing</span>
          </td>
          <td class="hidden px-2 py-1 text-slate-600 tabular-nums lg:table-cell">
            <span v-if="r.record" class="whitespace-nowrap">{{ r.races.length }} {{ r.races.length === 1 ? 'race' : 'races' }}</span>
            <span v-else :title="r.races.map((x) => `R${x.number}: ${pts(x.points)}`).join('\n')">{{
              raceRanges(r.races.map((x) => x.number))
            }}</span>
          </td>
          <td class="px-2 py-1 text-right">
            <span v-if="r.record" class="whitespace-nowrap tabular-nums" title="The team's record in the races they sailed">{{ recordText(r.record) }}</span>
            <Placement v-else :position="r.divisionPosition" :of="r.regatta.entryCount" />
          </td>
          <td class="px-2 py-1 text-right"><Placement :position="r.overallPosition" :of="r.regatta.entryCount" /></td>
        </tr>
        <tr v-if="!results.length">
          <td colspan="7" class="px-2 py-4 text-center text-slate-500">No regattas sailed yet.</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
