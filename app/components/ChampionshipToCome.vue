<script setup lang="ts">
import type { Championship } from '~~/shared/types/api'
import { dateRange, dayLabel } from '~~/shared/utils/format'

/** The places nobody has yet: how many each conference has, and what decides them. */
const props = defineProps<{ championship: Championship }>()

const where = (t: Championship['toCome'][number]) => t.regatta?.venue?.name ?? t.regatta?.hosts.map((h) => h.schoolName).join(', ')
const anywhere = computed(() => props.championship.toCome.some(where))
</script>

<template>
  <div class="w-fit max-w-full rounded border border-slate-200 bg-surface">
    <table class="text-[13px] leading-5">
      <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th scope="col" class="px-2 py-1 text-right">Places</th>
          <th scope="col" class="px-2 py-1 text-left">Decided by</th>
          <th scope="col" class="px-2 py-1 text-left">When</th>
          <th v-if="anywhere" scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Where</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <tr v-for="t in championship.toCome" :key="t.named" class="align-top">
          <td class="px-2 py-1 text-right tabular-nums">{{ t.places }}</td>
          <td class="px-2 py-1">
            <NuxtLink v-if="t.regatta" :to="`/${t.regatta.season}/${t.regatta.slug}`" :title="t.regatta.name">{{ t.named }}</NuxtLink>
            <template v-else>{{ t.named }}</template>
          </td>
          <td class="px-2 py-1 whitespace-nowrap text-slate-600">
            <StatusLabel v-if="t.regatta?.status === 'in_progress'" :status="t.regatta.status" />
            <template v-else-if="t.regatta">{{ dateRange(t.regatta.startDate, t.regatta.endDate) }}</template>
            <span v-else class="text-slate-400">–</span>
          </td>
          <td v-if="anywhere" class="hidden px-2 py-1 text-slate-600 sm:table-cell">{{ where(t) }}</td>
        </tr>
        <tr v-if="championship.atLarge" class="align-top">
          <td class="px-2 py-1 text-right tabular-nums">{{ championship.atLarge.places }}</td>
          <td class="px-2 py-1">Selection committee <span class="whitespace-nowrap text-slate-500">(at-large)</span></td>
          <td class="px-2 py-1 whitespace-nowrap text-slate-600">{{ championship.atLarge.announced ? dayLabel(championship.atLarge.announced) : '–' }}</td>
          <td v-if="anywhere" class="hidden sm:table-cell" />
        </tr>
      </tbody>
    </table>
  </div>
</template>
