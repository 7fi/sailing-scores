<script setup lang="ts">
import type { RegattaSummary, StandingRow } from '~~/shared/types/api'
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { ordinal, pts } from '~~/shared/utils/format'
import { divisionFills } from '~/utils/labels'

/**
 * Where each team's points came from: one bar per team in finishing order, split by division,
 * with team penalties as a grey tail. A short segment is a division that sailed well.
 */
const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[] }>()

const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount) as Division[])
const rows = computed(() =>
  props.standings
    .filter((s) => s.points != null)
    .map((s) => {
      const segments = divisions.value.map((d) => {
        const r = s.divisions[d]
        return { division: d, points: r ? r.points - r.penaltyPoints : 0, position: r?.position ?? null }
      })
      const penalty = divisions.value.reduce((sum, d) => sum + (s.divisions[d]?.penaltyPoints ?? 0), 0)
      return { standing: s, segments, penalty, total: s.points! }
    }),
)
const max = computed(() => Math.max(1, ...rows.value.map((r) => r.total)))
const pct = (v: number) => `${(v / max.value) * 100}%`
/** Numbers go inside a segment only when it's wide enough to hold them. */
const fits = (v: number) => v / max.value >= 0.07

const hovered = ref<number | null>(null)
const describe = (r: (typeof rows.value)[number]) =>
  [
    ...r.segments.map((g) => `${g.division}: ${pts(g.points)} pts${g.position ? ` (${ordinal(g.position)} in ${g.division})` : ''}`),
    ...(r.penalty ? [`Penalties: ${pts(r.penalty)} pts`] : []),
  ].join('\n')
</script>

<template>
  <section>
    <SectionHeading>Points by division</SectionHeading>
    <div class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
      <span v-for="d in divisions" :key="d" class="inline-flex items-center gap-1">
        <span class="size-2.5 rounded-sm" :style="{ background: divisionFills[d] }" />{{ d }} Division
      </span>
      <span class="inline-flex items-center gap-1"><span class="size-2.5 rounded-sm bg-slate-300" />Penalties</span>
    </div>
    <div class="rounded border border-slate-200 bg-white px-2 py-1.5" role="list">
      <div
        v-for="r in rows"
        :key="r.standing.entryId"
        role="listitem"
        class="grid grid-cols-[8.5rem_minmax(0,1fr)_2rem] items-center gap-2 rounded-sm py-px sm:grid-cols-[11rem_minmax(0,1fr)_2rem]"
        :class="{ 'bg-slate-50': hovered === r.standing.entryId }"
        :title="describe(r)"
        @pointerenter="hovered = r.standing.entryId"
        @pointerleave="hovered = null"
      >
        <span class="flex min-w-0 items-center gap-1 text-xs">
          <span class="w-4 shrink-0 text-right font-semibold tabular-nums">{{ r.standing.position }}</span>
          <TeamBurgee :slug="r.standing.team.slug" size="xs" />
          <span class="truncate">{{ r.standing.team.schoolName }}</span>
          <span v-if="/\d$/.test(r.standing.entryName)" class="shrink-0 text-slate-500">{{ r.standing.entryName.match(/\d+$/)![0] }}</span>
        </span>
        <span class="flex h-4 items-center gap-0.5 text-[10px] leading-none font-medium text-white tabular-nums">
          <span
            v-for="g in r.segments"
            :key="g.division"
            class="flex h-full items-center justify-center first:rounded-l-sm last:rounded-r-sm"
            :style="{ width: pct(g.points), background: divisionFills[g.division] }"
            :aria-label="`${g.division}: ${pts(g.points)} points`"
            >{{ fits(g.points) ? pts(g.points) : '' }}</span
          >
          <span
            v-if="r.penalty"
            class="flex h-full items-center justify-center bg-slate-300 text-slate-700 last:rounded-r-sm"
            :style="{ width: pct(r.penalty) }"
            :aria-label="`Penalties: ${pts(r.penalty)} points`"
            >{{ fits(r.penalty) ? pts(r.penalty) : '' }}</span
          >
        </span>
        <span class="text-right text-xs font-semibold tabular-nums">{{ pts(r.total) }}</span>
      </div>
    </div>
    <p class="mt-1 text-xs text-slate-500">Each team's total split by division, in finishing order. Shorter is better.</p>
  </section>
</template>
