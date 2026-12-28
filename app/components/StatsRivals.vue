<script setup lang="ts">
import type { SailorRival } from '~~/shared/types/api'
import type { RacingKind } from '~~/shared/utils/sailorStats'

/** Who a sailor has raced most, and how often they were ahead. A row opens the two side by side. */
const props = defineProps<{ slug: string; rivals: SailorRival[]; kind: RacingKind }>()
const team = computed(() => props.kind === 'team')
</script>

<template>
  <section v-if="rivals.length" class="min-w-0">
    <SectionHeading>Raced against most</SectionHeading>
    <div class="overflow-hidden rounded border border-slate-200 bg-surface">
      <table class="w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Sailor</th>
            <th scope="col" class="px-2 py-1 text-right">Races</th>
            <th scope="col" class="px-2 py-1 text-right">
              <Hint :text="team ? 'Races won and lost against their team' : 'Races ahead of them and behind them'">{{ team ? 'Record' : 'Ahead' }}</Hint>
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="r in rivals" :key="r.sailor.slug" class="row">
            <td class="px-2 py-1">
              <RowLink :to="`/compare/${slug}/${r.sailor.slug}`" />
              <NuxtLink :to="`/compare/${slug}/${r.sailor.slug}`">{{ r.sailor.name }}</NuxtLink
              ><span v-if="r.sailor.team" class="text-xs text-slate-500">{{ ` ${r.sailor.team.schoolName}` }}</span>
            </td>
            <td class="px-2 py-1 text-right text-slate-600 tabular-nums">{{ r.races }}</td>
            <td class="px-2 py-1 text-right font-medium whitespace-nowrap tabular-nums">{{ r.ahead }}–{{ r.behind }}<template v-if="r.even">–{{ r.even }}</template></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="kind !== 'singlehanded'" class="mt-1 text-xs text-slate-500">Only races where both were skippers, or both crews.</p>
  </section>
</template>
