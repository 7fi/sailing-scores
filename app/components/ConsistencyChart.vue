<script setup lang="ts">
import type { Progression } from '~~/shared/scoring/progression'
import type { RegattaSummary, StandingRow } from '~~/shared/types/api'
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { ordinal, pts } from '~~/shared/utils/format'
import { divisionFills } from '~/utils/labels'

/**
 * Every finish for every team: one row per team in finishing order, one lane per division,
 * a dot per race at the points it scored. A tight cluster on the left is a team that sailed
 * clean; a wide spread is one that mixed good races with bad. Penalty finishes are hollow.
 */
const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[]; progression: Progression }>()

const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount) as Division[])
const entryById = computed(() => new Map(props.progression.entries.map((e) => [e.entryId, e])))

const rows = computed(() =>
  props.standings
    .filter((s) => s.points != null)
    .map((s) => {
      const e = entryById.value.get(s.entryId)
      const finishes = props.progression.steps.flatMap((step, i) => {
        const points = e?.points[i]
        return points == null ? [] : [{ ...step, points, code: e!.codes[i] }]
      })
      const average = finishes.length ? finishes.reduce((sum, f) => sum + f.points, 0) / finishes.length : null
      return { standing: s, finishes, average }
    }),
)

const max = computed(() => Math.max(2, ...rows.value.flatMap((r) => r.finishes.map((f) => f.points))))
const x = (p: number) => `${((p - 1) / (max.value - 1)) * 100}%`
const tickStep = computed(() => [1, 2, 5, 10, 20, 50].find((s) => max.value / s <= 6) ?? 100)
const ticks = computed(() => [1, ...Array.from({ length: Math.floor(max.value / tickStep.value) }, (_, i) => (i + 1) * tickStep.value)].filter((t, i, a) => t <= max.value && a.indexOf(t) === i))

const laneH = 7
const rowH = computed(() => divisions.value.length * laneH + 4)
const laneY = (d: Division) => `${2 + (divisions.value.indexOf(d) + 0.5) * laneH}px`

const title = (f: (typeof rows.value)[number]['finishes'][number]) =>
  `${f.number}${f.division}: ${f.code ? `${f.code}, ${pts(f.points)} pts` : `${ordinal(f.points)}`}`
const hovered = ref<number | null>(null)
</script>

<template>
  <section>
    <SectionHeading>Every finish</SectionHeading>
    <div class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
      <span v-for="d in divisions" :key="d" class="inline-flex items-center gap-1">
        <span class="size-2 rounded-full" :style="{ background: divisionFills[d] }" />{{ d }} Division
      </span>
      <span class="inline-flex items-center gap-1"><span class="size-2 rounded-full border-[1.5px] border-slate-500" />Penalty or redress</span>
      <span class="inline-flex items-center gap-1"><span class="h-2.5 w-0.5 bg-slate-800" />Average</span>
    </div>
    <div class="rounded border border-slate-200 bg-white px-2 pt-1.5 pb-1">
      <div
        v-for="r in rows"
        :key="r.standing.entryId"
        class="grid grid-cols-[8.5rem_minmax(0,1fr)_2rem] items-center gap-x-2 border-t border-slate-100 first:border-t-0 sm:grid-cols-[11rem_minmax(0,1fr)_2rem]"
        :class="{ 'bg-slate-50': hovered === r.standing.entryId }"
        @pointerenter="hovered = r.standing.entryId"
        @pointerleave="hovered = null"
      >
        <span class="flex min-w-0 items-center gap-1 text-xs">
          <span class="w-4 shrink-0 text-right font-semibold tabular-nums">{{ r.standing.position }}</span>
          <TeamBurgee :slug="r.standing.team.slug" size="xs" />
          <span class="truncate">{{ r.standing.team.schoolName }}</span>
          <span v-if="/\d$/.test(r.standing.entryName)" class="shrink-0 text-slate-500">{{ r.standing.entryName.match(/\d+$/)![0] }}</span>
        </span>
        <span class="relative mx-1" :style="{ height: `${rowH}px` }">
          <span v-for="t in ticks" :key="t" class="absolute inset-y-0 w-px bg-slate-100" :style="{ left: x(t) }" />
          <span
            v-if="r.average != null"
            class="absolute top-0 bottom-0 z-10 w-0.5 -translate-x-1/2 bg-slate-800"
            :style="{ left: x(r.average) }"
            :title="`Average ${pts(Math.round(r.average * 10) / 10)} pts per race`"
          />
          <span
            v-for="f in r.finishes"
            :key="`${f.number}${f.division}`"
            class="absolute size-[7px] -translate-1/2 rounded-full"
            :style="{
              left: x(f.points),
              top: laneY(f.division),
              background: f.code ? 'white' : divisionFills[f.division],
              border: f.code ? `1.5px solid ${divisionFills[f.division]}` : undefined,
              opacity: f.code ? 1 : 0.75,
            }"
            :title="title(f)"
          />
        </span>
        <span class="text-right text-xs text-slate-600 tabular-nums">{{ r.average != null ? pts(Math.round(r.average * 10) / 10) : '–' }}</span>
      </div>
      <!-- Axis -->
      <div class="grid grid-cols-[8.5rem_minmax(0,1fr)_2rem] gap-x-2 border-t border-slate-200 pt-0.5 sm:grid-cols-[11rem_minmax(0,1fr)_2rem]">
        <span class="text-[11px] text-slate-500">Points in the race</span>
        <span class="relative mx-1 h-4 text-[11px] text-slate-500 tabular-nums">
          <span v-for="t in ticks" :key="t" class="absolute -translate-x-1/2" :style="{ left: x(t) }">{{ t }}</span>
        </span>
        <span class="text-right text-[11px] text-slate-500">Avg</span>
      </div>
    </div>
    <p class="mt-1 text-xs text-slate-500">
      Each dot is one race: further left is a better finish. A tight cluster is a team that sailed clean all regatta.
    </p>
  </section>
</template>
