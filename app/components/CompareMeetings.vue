<script setup lang="ts">
import type { Meeting } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'

/** The regattas where two sailors raced each other, newest first. A long list starts cut short. */
const props = defineProps<{ meetings: Meeting[]; names: { a: string; b: string } }>()
const SHORT = 12
const all = ref(false)
const shown = computed(() => (all.value || props.meetings.length <= SHORT + 3 ? props.meetings : props.meetings.slice(0, SHORT)))
const page = (m: Meeting) => `/${m.regatta.season}/${m.regatta.slug}/full-scores`
const boat = (m: Meeting, who: 'a' | 'b') => compareBoat(m.boats[who], m.kind === 'singlehanded')
</script>

<template>
  <section>
    <SectionHeading>Where they met<span class="font-normal normal-case">{{ regattasText(meetings.length) }}</span></SectionHeading>
    <div class="overflow-hidden rounded border border-slate-200 bg-surface">
      <table class="w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Regatta</th>
            <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Date</th>
            <th v-for="who in ['a', 'b'] as const" :key="who" scope="col" class="px-2 py-1 text-right whitespace-nowrap">
              <span class="mr-1.5 inline-block size-2 rounded-full" :style="{ background: compareColors[who] }" />{{ names[who] }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="m in shown" :key="page(m)" class="row align-top">
            <td class="px-2 py-1">
              <RowLink :to="page(m)" />
              <NuxtLink :to="page(m)" class="font-medium">{{ m.regatta.name }}</NuxtLink>
              <span class="block text-xs text-slate-500 sm:hidden">{{ dateRange(m.regatta.startDate, m.regatta.startDate, true) }}</span>
              <span v-if="m.kind !== 'fleet'" class="block text-xs text-slate-500">{{ racingKinds[m.kind] }}</span>
            </td>
            <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 sm:table-cell">{{ dateRange(m.regatta.startDate, m.regatta.startDate, true) }}</td>
            <td v-for="who in ['a', 'b'] as const" :key="who" class="px-2 py-1 text-right tabular-nums">
              <span :class="m[who] > m[who === 'a' ? 'b' : 'a'] ? 'font-semibold' : 'text-slate-600'">{{ m[who] }}</span>
              <span v-if="boat(m, who)" class="block text-xs text-slate-500">{{ boat(m, who) }}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <button v-if="shown.length < meetings.length" type="button" class="btn-link w-full border-t border-slate-100 px-2 py-1 text-left" @click="all = true">Show all {{ meetings.length }}</button>
    </div>
    <p class="mt-1 text-xs text-slate-500">Races each finished ahead in, or that their team won.</p>
  </section>
</template>
