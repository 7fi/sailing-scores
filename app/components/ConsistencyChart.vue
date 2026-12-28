<script setup lang="ts">
import { middleHalf, type Progression } from '~~/shared/scoring/progression'
import type { RegattaSummary, StandingRow } from '~~/shared/types/api'
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { ordinal, pts } from '~~/shared/utils/format'
import { divisionFills } from '~/utils/labels'

/**
 * Every finish for every team. Each team gets its own separate track, best finish on the left,
 * with its usual range (the middle half of its races) shaded. Nothing runs between the tracks,
 * so they read as a list of teams and not as one scatter plot. Inside a track there's a lane
 * per division; finishes a team repeated share a dot, which grows. Penalty finishes are hollow.
 */
const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[]; progression: Progression }>()

const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount) as Division[])
const multi = computed(() => divisions.value.length > 1)
/** "team" or, at a singlehanded regatta, "sailor". */
const who = computed(() => (props.regatta.singlehanded ? 'sailor' : 'team'))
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
      const dots = new Map<string, { division: Division; points: number; hollow: boolean; races: string[] }>()
      for (const f of finishes) {
        const key = `${f.division}${f.points}${f.code ? '*' : ''}`
        const dot = dots.get(key) ?? { division: f.division, points: f.points, hollow: !!f.code, races: [] }
        dot.races.push(`${f.number}${multi.value ? f.division : ''}${f.code ? ` (${f.code})` : ''}`)
        dots.set(key, dot)
      }
      return { standing: s, finishes, average, usual: middleHalf(finishes.map((f) => f.points)), dots: [...dots.entries()] }
    }),
)

const max = computed(() => Math.max(2, ...rows.value.flatMap((r) => r.finishes.map((f) => f.points))))
const x = (p: number) => `${((p - 1) / (max.value - 1)) * 100}%`
const tickStep = computed(() => [1, 2, 5, 10, 20, 50].find((s) => max.value / s <= 5) ?? 100)
/** 1st, then every step, leaving out one that would crowd 1st. */
const ticks = computed(() => {
  const step = tickStep.value
  const steps = Array.from({ length: Math.floor(max.value / step) }, (_, i) => (i + 1) * step)
  return [1, ...steps.filter((t) => t - 1 >= step * 0.75)]
})

const laneH = 9
const trackH = computed(() => divisions.value.length * laneH + 2)
const laneY = (d: Division) => `${1 + (divisions.value.indexOf(d) + 0.5) * laneH}px`

/** Dot area follows how many times the team finished there, up to what a lane can hold. */
const most = computed(() => Math.max(1, ...rows.value.flatMap((r) => r.dots.map(([, d]) => d.races.length))))
const dotSize = (n: number) => (most.value === 1 ? 7 : Math.round(5 + 5 * ((Math.sqrt(n) - 1) / (Math.sqrt(most.value) - 1))))

type Row = (typeof rows.value)[number]
const dotTitle = (d: Row['dots'][number][1]) =>
  `${d.hollow ? `${pts(d.points)} pts` : ordinal(d.points)}${d.races.length > 1 ? ` ×${d.races.length}` : ''}: race${d.races.length > 1 ? 's' : ''} ${d.races.join(', ')}`
/** The same for all of a row's dots, best first: they're too small to tap. */
const dotsText = (r: Row) => r.dots.map(([, d]) => d).sort((a, b) => a.points - b.points).map(dotTitle).join('\n')

/**
 * A DNF or DSQ scores one more than last place, which isn't a place anyone can finish in. Last
 * place comes from the finishes: it isn't the number of teams when divisions race together.
 */
const lastPlace = computed(() => Math.max(1, ...rows.value.flatMap((r) => r.finishes.filter((f) => !f.code).map((f) => f.points))))
const place = (p: number) => ordinal(Math.min(Math.round(p), Math.round(lastPlace.value)))
const usualText = (r: Row) => {
  if (!r.usual) return '–'
  const from = place(r.usual[0])
  const to = place(r.usual[1])
  return from === to ? from : `${from}–${to}`
}
/** The first row spelled out, so there's a worked example of how to read the rest. */
const example = computed(() => {
  const r = rows.value[0]
  if (!r?.usual) return null
  return `${shortEntryName(r.standing, props.standings)} usually finished ${usualText(r).replace('–', ' to ')}.`
})
const cols = 'grid-cols-[7.5rem_minmax(0,1fr)_4rem_1.75rem] sm:grid-cols-[11rem_minmax(0,1fr)_4.25rem_2rem]'
const hovered = ref<number | null>(null)
</script>

<template>
  <section>
    <SectionHeading>Every finish</SectionHeading>
    <p class="mb-1 text-[13px] text-slate-700">
      Each row is one {{ who }}'s races, best finishes on the left. The shaded part is its usual range: the middle half of its races.
      {{ example }}
    </p>
    <div class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
      <span v-for="d in multi ? divisions : []" :key="d" class="inline-flex items-center gap-1">
        <span class="size-2 rounded-full" :style="{ background: divisionFills[d] }" />{{ d }} Division
      </span>
      <span v-if="most > 1" class="inline-flex items-center gap-1">
        <span class="size-[5px] rounded-full bg-slate-500" /><span class="size-2.5 rounded-full bg-slate-500" />Repeated finish
      </span>
      <span class="inline-flex items-center gap-1"><span class="size-2 rounded-full border-[1.5px] border-slate-500" />Penalty or redress</span>
      <span class="inline-flex items-center gap-1"><span class="h-2.5 w-4 rounded-sm bg-slate-300" />Usual range</span>
      <span class="inline-flex items-center gap-1"><span class="h-2.5 w-0.5 bg-slate-800" />Average</span>
    </div>
    <div class="rounded border border-slate-200 bg-surface px-2 pt-1 pb-1.5">
      <div class="grid items-end gap-x-2 pb-0.5 text-[11px] text-slate-500" :class="cols">
        <span>Finish in each race</span>
        <span class="relative mx-2 h-4 tabular-nums">
          <span v-for="t in ticks" :key="t" class="absolute -translate-x-1/2" :style="{ left: x(t) }">{{ ordinal(t) }}</span>
        </span>
        <span class="text-right">Usual</span>
        <span class="text-right">Avg</span>
      </div>
      <div
        v-for="r in rows"
        :key="r.standing.entryId"
        class="grid items-center gap-x-2 rounded-sm py-[1.5px]"
        :class="[cols, hovered === r.standing.entryId && 'bg-slate-50']"
        @pointerenter="hovered = r.standing.entryId"
        @pointerleave="hovered = null"
      >
        <span class="flex min-w-0 items-center gap-1 text-xs">
          <span class="w-4 shrink-0 text-right font-semibold tabular-nums">{{ r.standing.position }}</span>
          <TeamBurgee :slug="r.standing.team.slug" size="xs" />
          <Hint :text="dotsText(r)" cut class="min-w-0">{{ r.standing.sailor?.name ?? r.standing.team.schoolName }}</Hint>
          <span v-if="!r.standing.sailor && /\d$/.test(r.standing.entryName)" class="shrink-0 text-slate-500">{{ r.standing.entryName.match(/\d+$/)![0] }}</span>
        </span>
        <span class="rounded bg-slate-100 px-2">
          <span class="relative block" :style="{ height: `${trackH}px` }">
            <span
              v-if="r.usual"
              class="absolute inset-y-0 rounded bg-slate-300"
              :style="{ left: `calc(${x(r.usual[0])} - 7px)`, right: `calc(100% - ${x(r.usual[1])} - 7px)` }"
            />
            <!-- Scale marks cut into this track only, so no line joins one team to the next. -->
            <span v-for="t in ticks" :key="t" class="absolute inset-y-0 w-px bg-surface" :style="{ left: x(t) }" />
            <span
              v-if="r.average != null"
              class="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-slate-800"
              :style="{ left: x(r.average) }"
              :title="`Average ${pts(Math.round(r.average * 10) / 10)} pts per race`"
            />
            <span
              v-for="[key, d] in r.dots"
              :key="key"
              class="absolute -translate-1/2 rounded-full"
              :style="{
                left: x(d.points),
                top: laneY(d.division),
                width: `${dotSize(d.races.length)}px`,
                height: `${dotSize(d.races.length)}px`,
                background: d.hollow ? 'var(--color-surface)' : divisionFills[d.division],
                border: d.hollow ? `1.5px solid ${divisionFills[d.division]}` : undefined,
              }"
              :title="dotTitle(d)"
            />
          </span>
        </span>
        <span class="text-right text-xs whitespace-nowrap text-slate-800 tabular-nums">{{ usualText(r) }}</span>
        <span class="text-right text-xs text-slate-600 tabular-nums">{{ r.average != null ? pts(Math.round(r.average * 10) / 10) : '–' }}</span>
      </div>
    </div>
    <p class="mt-1 text-xs text-slate-500">A short shaded part is a consistent {{ who }}; a long one mixed good races with bad. They're in finishing order.</p>
  </section>
</template>
