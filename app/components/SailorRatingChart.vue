<script setup lang="ts">
import type { SailorRole } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { likelyWords, positionMarks, ratingMarks, ratingText, signed } from '~~/shared/utils/rankings'

/**
 * A sailor's rank or rating in every ranking so far, with a bar under it for each regatta they sailed: how
 * much that regatta moved their rating. Both share one time line, so what moved the line is right below it.
 * `pointed` is a regatta to pick out (the row pointed at in the table under the chart), as "season/slug",
 * and a click on the chart picks one.
 */
const props = defineProps<{ role: SailorRole; days: string[]; show: 'rank' | 'rating'; pointed?: string | null }>()
const emit = defineEmits<{ pick: [regatta: string] }>()

const first = computed(() => props.days.indexOf(props.role.history[0]!.day))
const days = computed(() => props.days.slice(first.value, props.days.indexOf(props.role.history.at(-1)!.day) + 1))

/** The line: how high each ranking is, and the ends of its likely range. In ranks, lower numbers are higher. */
const points = computed(() =>
  props.role.history.flatMap((h) => {
    const i = days.value.indexOf(h.day)
    if (props.show === 'rating') return [{ i, value: h.rating, high: h.rating + h.margin, low: h.rating - h.margin }]
    return h.position == null ? [] : [{ i, value: h.position, high: h.best!, low: h.worst! }]
  }),
)
/** Rankings in a row, without a gap where they weren't in one. */
const stretches = computed(() => {
  const out: (typeof points.value)[] = []
  for (const p of points.value) {
    if (out.at(-1)?.at(-1)?.i === p.i - 1) out.at(-1)!.push(p)
    else out.push([p])
  }
  return out
})
const changes = computed(() =>
  props.role.changes.flatMap((c) => {
    const i = days.value.indexOf(c.day)
    return i < 0 ? [] : [{ i, points: c.points, name: c.regatta.name, key: `${c.regatta.season}/${c.regatta.slug}` }]
  }),
)

// ---------------------------------------------------------------- layout
const root = ref<HTMLElement>()
const width = useElementWidth(root, 880)
const m = { left: 44, right: 12 }
const { step, plotWidth, x, seasons } = useRankingAxis(days, width, m)
const LINE = { top: 8, height: 140 }
const BARS = { top: LINE.top + LINE.height + 26, height: 56 }
const HEIGHT = BARS.top + BARS.height + 20
/** Rounded, since the server and the browser can differ in the last digit of a logarithm. */
const round = (n: number) => Math.round(n * 10) / 10

const marks = computed(() => {
  const values = points.value.flatMap((p) => [p.high, p.low])
  const [least, most] = values.length ? [Math.min(...values), Math.max(...values)] : [1, 2]
  return props.show === 'rating' ? ratingMarks(least, most).reverse() : positionMarks(least, most)
})
const scaled = (value: number) => (props.show === 'rating' ? value : Math.log(value))
const y = (value: number) => {
  const [top, bottom] = [scaled(marks.value[0]!), scaled(marks.value.at(-1)!)]
  return round(LINE.top + ((scaled(value) - top) / (bottom - top)) * LINE.height)
}
const line = (s: typeof points.value) => `M${s.map((p) => `${x(p.i)},${y(p.value)}`).join('L')}`
const band = (s: typeof points.value) => `M${[...s.map((p) => `${x(p.i)},${y(p.high)}`), ...s.toReversed().map((p) => `${x(p.i)},${y(p.low)}`)].join('L')}Z`

/** The most any regatta moved them up and down. At least 10, so that small changes look small. */
const most = computed(() => ({
  up: Math.max(10, ...changes.value.map((c) => c.points)),
  down: Math.max(10, ...changes.value.map((c) => -c.points)),
}))
const barY = (value: number) => round(BARS.top + ((most.value.up - value) / (most.value.up + most.value.down)) * BARS.height)
/** Regattas first counted in the same week stand next to each other. */
const bars = computed(() =>
  [...Map.groupBy(changes.value, (c) => c.i).values()].flatMap((week) => {
    const w = Math.min(9, Math.max(2, (step.value * 0.75) / week.length))
    return week.map((c, k) => ({
      ...c,
      x: round(x(c.i) + (k - week.length / 2) * w + 0.5),
      w: round(Math.max(1.5, w - 1)),
      y: Math.min(barY(c.points), barY(0)),
      h: Math.max(1, round(Math.abs(barY(c.points) - barY(0)))),
    }))
  }),
)

// ---------------------------------------------------------------- interaction
const hovered = ref<number | null>(null)
const pointedAt = computed(() => changes.value.find((c) => c.key === props.pointed)?.i ?? null)
const at = computed(() => hovered.value ?? pointedAt.value)
/** The week pointed at on the chart: the ranking then, and the regattas that were new in it. */
const tip = computed(() => {
  if (hovered.value == null) return null
  const i = hovered.value
  const left = x(i) < width.value / 2
  return {
    day: days.value[i]!,
    rated: props.role.history.find((h) => h.day === days.value[i]),
    regattas: changes.value.filter((c) => c.i === i),
    style: left ? { left: `${x(i) + 10}px` } : { right: `${width.value - x(i) + 10}px` },
  }
})
const stops = computed(() => [...new Set([...points.value, ...changes.value].map((p) => p.i))])
let seen = false
/** Lifting a finger counts as leaving too, but what it tapped should stay up. */
const onLeave = (e: PointerEvent) => e.pointerType === 'mouse' && (hovered.value = null)
function onPoint(e: PointerEvent) {
  const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left
  const nearest = stops.value.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a))
  if (e.type === 'pointerdown') seen = e.pointerType === 'mouse' || hovered.value === nearest
  hovered.value = nearest
}
/** With a finger, the first tap shows what's there and the second picks it. */
function onClick(e: MouseEvent) {
  const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left
  const week = bars.value.filter((b) => b.i === hovered.value)
  if (seen && week.length) emit('pick', week.reduce((a, b) => (Math.abs(b.x + b.w / 2 - px) < Math.abs(a.x + a.w / 2 - px) ? b : a)).key)
}
const dot = computed(() => points.value.find((p) => p.i === at.value) ?? (at.value == null ? points.value.at(-1) : undefined))
const faded = (b: { i: number; key: string }) => (hovered.value != null ? b.i !== hovered.value : pointedAt.value != null && b.key !== props.pointed)

const summary = computed(() => {
  const last = props.role.history.at(-1)!
  return `${last.position ? `${ordinal(last.position)}, rated` : 'Rated'} ${ratingText(last.rating, props.role.list)} on ${dateRange(last.day, last.day, true)}. The table has what each regatta did.`
})
</script>

<template>
  <div ref="root" class="relative" @pointerleave="onLeave">
    <svg
      :width="width"
      :height="HEIGHT"
      class="block text-[11px] tabular-nums select-none"
      :class="{ 'cursor-pointer': tip?.regattas.length }"
      style="touch-action: pan-y"
      role="img"
      :aria-label="`${show === 'rating' ? 'Rating' : 'Rank'} over time: ${summary}`"
      @pointermove="onPoint"
      @pointerdown="onPoint"
      @click="onClick"
    >
      <g shape-rendering="crispEdges">
        <line v-for="k in marks" :key="k" :x1="m.left" :x2="m.left + plotWidth" :y1="y(k)" :y2="y(k)" class="stroke-slate-100" />
        <line v-for="s in seasons.slice(1)" :key="s.label" :x1="x(s.i)" :x2="x(s.i)" :y1="LINE.top" :y2="BARS.top + BARS.height + 4" class="stroke-slate-200" />
        <line v-if="at != null" :x1="x(at)" :x2="x(at)" :y1="LINE.top" :y2="BARS.top + BARS.height" class="stroke-slate-400" />
      </g>
      <text v-for="k in marks" :key="`t${k}`" :x="m.left - 10" :y="y(k) + 4" text-anchor="end" class="fill-slate-500">{{ show === 'rating' ? ratingText(k, role.list) : k }}</text>
      <template v-for="s in seasons" :key="`n${s.label}`">
        <text v-if="s.named" :x="x(s.i) + 2" :y="HEIGHT - 5" class="fill-slate-500">{{ s.label }}</text>
      </template>

      <path v-for="s in stretches" :key="`b${s[0]!.i}`" :d="band(s)" class="fill-navy-500/20" />
      <path v-for="s in stretches" :key="`l${s[0]!.i}`" :d="line(s)" fill="none" class="stroke-navy-500" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <circle v-if="dot" :cx="x(dot.i)" :cy="y(dot.value)" r="4" class="fill-navy-500 stroke-surface" stroke-width="2" />

      <template v-if="bars.length">
        <text :x="m.left - 4" :y="BARS.top - 6" class="fill-slate-500">What each regatta did to the rating</text>
        <text :x="m.left - 10" :y="BARS.top + 8" text-anchor="end" class="fill-slate-500">{{ signed(most.up) }}</text>
        <text :x="m.left - 10" :y="BARS.top + BARS.height" text-anchor="end" class="fill-slate-500">{{ signed(-most.down) }}</text>
        <line :x1="m.left" :x2="m.left + plotWidth" :y1="barY(0)" :y2="barY(0)" class="stroke-slate-300" shape-rendering="crispEdges" />
        <rect
          v-for="b in bars"
          :key="b.key"
          :x="b.x"
          :y="b.y"
          :width="b.w"
          :height="b.h"
          :class="[b.points < 0 ? 'fill-red-500' : 'fill-emerald-600', { 'opacity-30': faded(b) }]"
        />
      </template>
    </svg>
    <div v-if="tip" class="pointer-events-none absolute top-1 z-10 max-w-64 rounded border border-slate-200 bg-surface px-2 py-1 text-xs leading-4 shadow-md" :style="tip.style">
      <div class="text-[11px] font-semibold text-slate-500">{{ dateRange(tip.day, tip.day, true) }}</div>
      <template v-if="tip.rated">
        <div class="text-slate-900 tabular-nums">
          <template v-if="tip.rated.position">{{ ordinal(tip.rated.position) }}<span class="text-slate-600">, likely {{ likelyWords({ best: tip.rated.best!, worst: tip.rated.worst! }) }}</span></template>
          <template v-else>Too few races for a rank</template>
        </div>
        <div class="text-slate-600 tabular-nums">Rating {{ ratingText(tip.rated.rating, role.list) }} ±{{ Math.round(tip.rated.margin) }}</div>
      </template>
      <div v-for="r in tip.regattas" :key="r.key" class="flex gap-1.5"><RatingChange :points="r.points" />{{ r.name }}</div>
    </div>
  </div>
</template>
