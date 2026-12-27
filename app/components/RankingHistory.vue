<script setup lang="ts">
import type { Ranked } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { bySeason, likelyWords, positionMarks, ratingText, type RankingList } from '~~/shared/utils/rankings'

/**
 * A position in every ranking so far, 1st at the top, with the likely places shaded. The rankings are
 * evenly spaced, whatever the days between them, so summers don't take up room. The line breaks where
 * they weren't ranked. Given the `day` the page is showing, it's marked, and a click picks another.
 */
const props = defineProps<{
  list: RankingList
  /** Every day there are rankings for, oldest first. */
  days: string[]
  history: (Ranked & { day: string })[]
  day?: string
}>()
const emit = defineEmits<{ pick: [day: string] }>()

const byDay = computed(() => new Map(props.history.map((h) => [h.day, h])))
const days = computed(() => {
  const at = (day?: string) => props.days.indexOf(day ?? '')
  return props.days.slice(at(props.history[0]?.day), at(props.history.at(-1)?.day) + 1)
})
const points = computed(() => days.value.flatMap((day, i) => (byDay.value.has(day) ? [{ ...byDay.value.get(day)!, i }] : [])))
/** Runs of rankings in a row. */
const stretches = computed(() => {
  const out: (typeof points.value)[] = []
  for (const p of points.value) {
    if (out.at(-1)?.at(-1)?.i === p.i - 1) out.at(-1)!.push(p)
    else out.push([p])
  }
  return out
})

// ---------------------------------------------------------------- layout
const root = ref<HTMLElement>()
const width = useElementWidth(root, 320)
const height = 132
const m = { top: 8, right: 10, bottom: 18, left: 30 }
const plotW = computed(() => Math.max(40, width.value - m.left - m.right))
const plotH = height - m.top - m.bottom
const marks = computed(() => positionMarks(Math.min(...points.value.map((p) => p.best)), Math.max(...points.value.map((p) => p.worst))))
/** Rounded, since the server and the browser can differ in the last digit of a logarithm. */
const round = (n: number) => Math.round(n * 10) / 10
const x = (i: number) => round(m.left + (days.value.length > 1 ? (i / (days.value.length - 1)) * plotW.value : plotW.value))
const y = (position: number) => {
  const [first, last] = [marks.value[0]!, marks.value.at(-1)!]
  return round(m.top + (Math.log(position / first) / Math.log(last / first)) * plotH)
}
const at = (i: number, position: number) => `${x(i)},${y(position)}`
const line = (s: typeof points.value) => `M${s.map((p) => at(p.i, p.position)).join('L')}`
const band = (s: typeof points.value) => `M${[...s.map((p) => at(p.i, p.best)), ...[...s].reverse().map((p) => at(p.i, p.worst))].join('L')}Z`

/** Each season's first ranking, named where there's room before the next. */
const seasons = computed(() => {
  let i = 0
  const starts = bySeason(days.value).map((s) => {
    const start = { label: s.season.toUpperCase(), i }
    i += s.days.length
    return start
  })
  let free = 0
  return starts.map((s) => {
    const named = x(s.i) >= free && x(s.i) + 26 <= width.value
    if (named) free = x(s.i) + 28
    return { ...s, named }
  })
})

// ---------------------------------------------------------------- interaction
const hovered = ref<number | null>(null)
const tip = computed(() => {
  const p = points.value.find((q) => q.i === hovered.value)
  return p && { p, left: x(p.i) < width.value / 2 ? `${x(p.i) + 10}px` : undefined, right: x(p.i) < width.value / 2 ? undefined : `${width.value - x(p.i) + 10}px` }
})
function onPointer(e: PointerEvent) {
  const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left
  let nearest: number | null = null
  for (const p of points.value) if (nearest == null || Math.abs(x(p.i) - px) < Math.abs(x(nearest) - px)) nearest = p.i
  hovered.value = nearest
}
/** On a phone a tap shows the numbers as well as picking the day. */
function onClick() {
  const p = points.value.find((q) => q.i === hovered.value)
  if (props.day && p) emit('pick', p.day)
}
/** Where the dot goes: what's pointed at, else the day shown, else the latest. */
const dot = computed(() => tip.value?.p ?? (props.day ? points.value.find((p) => p.day === props.day) : points.value.at(-1)))
/** Where the day shown is, even if they weren't ranked then. */
const dayX = computed(() => (props.day && days.value.includes(props.day) ? x(days.value.indexOf(props.day)) : null))
const summary = computed(() => {
  const best = [...points.value].sort((a, b) => a.position - b.position)[0]
  const last = points.value.at(-1)
  return best && last ? `${ordinal(last.position)} on ${dateRange(last.day, last.day, true)}. Highest: ${ordinal(best.position)} on ${dateRange(best.day, best.day, true)}.` : ''
})
</script>

<template>
  <div ref="root" class="relative" @pointerleave="hovered = null">
    <svg
      v-if="points.length"
      :width="width"
      :height="height"
      class="block text-[11px] tabular-nums select-none"
      :class="{ 'cursor-pointer': day }"
      style="touch-action: pan-y"
      role="img"
      :aria-label="`Position over time: ${summary}`"
      @pointermove="onPointer"
      @pointerdown="onPointer"
      @click="onClick"
    >
      <g shape-rendering="crispEdges">
        <line v-for="k in marks" :key="k" :x1="m.left" :x2="m.left + plotW" :y1="y(k)" :y2="y(k)" class="stroke-slate-100" />
        <line v-for="s in seasons.slice(1)" :key="s.label" :x1="x(s.i)" :x2="x(s.i)" :y1="m.top" :y2="m.top + plotH + 4" class="stroke-slate-200" />
        <line v-if="dayX != null" :x1="dayX" :x2="dayX" :y1="m.top" :y2="m.top + plotH" class="stroke-navy-500" />
        <line v-if="tip" :x1="x(tip.p.i)" :x2="x(tip.p.i)" :y1="m.top" :y2="m.top + plotH" class="stroke-slate-400" />
      </g>
      <text v-for="k in marks" :key="`t${k}`" :x="m.left - 6" :y="y(k) + 4" text-anchor="end" class="fill-slate-500">{{ k }}</text>
      <template v-for="s in seasons" :key="`n${s.label}`">
        <text v-if="s.named" :x="x(s.i) + 2" :y="height - 4" class="fill-slate-500">{{ s.label }}</text>
      </template>
      <path v-for="s in stretches" :key="`b${s[0]!.i}`" :d="band(s)" class="fill-navy-500/20" />
      <path
        v-for="s in stretches"
        :key="`l${s[0]!.i}`"
        :d="line(s)"
        fill="none"
        class="stroke-navy-500"
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
      <circle v-if="dot" :cx="x(dot.i)" :cy="y(dot.position)" r="4" class="fill-navy-500 stroke-surface" stroke-width="2" />
    </svg>
    <div
      v-if="tip"
      class="pointer-events-none absolute top-1 z-10 w-max rounded border border-slate-200 bg-surface px-2 py-1 text-xs leading-4 shadow-md"
      :style="{ left: tip.left, right: tip.right }"
    >
      <div class="text-[11px] font-semibold text-slate-500">{{ dateRange(tip.p.day, tip.p.day, true) }}</div>
      <div class="text-slate-900 tabular-nums">{{ ordinal(tip.p.position) }}<span class="text-slate-600">, likely {{ likelyWords(tip.p) }}</span></div>
      <div class="text-slate-600 tabular-nums">{{ ratingText(tip.p.rating, list) }} ±{{ Math.round(tip.p.margin) }}</div>
    </div>
  </div>
</template>
