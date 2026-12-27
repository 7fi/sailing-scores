<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'
import { bySeason } from '~~/shared/utils/rankings'

/**
 * Every ranking so far as a dot on a line, a season at a time. Scroll or drag along it and click a dot to
 * see the rankings as they were that day. ‹ › and the arrow keys go one ranking back or forward.
 */
const props = defineProps<{
  /** The day shown now. */
  day: string
  /** Oldest first. */
  days: string[]
}>()

const { asked, linkTo, go } = useRankingDay()
/** The one asked for moves at once, before its rankings have loaded. */
const picked = computed(() => (asked.value && props.days.includes(asked.value) ? asked.value : props.day))
const index = computed(() => props.days.indexOf(picked.value))
const dayText = (day: string) => dateRange(day, day, true)

// ---------------------------------------------------------------- layout
const STEP = 15
const BETWEEN_SEASONS = 14
const EDGE = 28
const HEIGHT = 34
const MIDDLE = 11

const seasons = computed(() => {
  let x = EDGE
  return bySeason(props.days).map((s, i) => {
    if (i) x += BETWEEN_SEASONS
    return { ...s, dots: s.days.map((day) => ({ day, x: (x += STEP) - STEP })) }
  })
})
const dots = computed(() => seasons.value.flatMap((s) => s.dots))
const width = computed(() => (dots.value.at(-1)?.x ?? 0) + EDGE)

/** The season under its first dot, then each month where there's room before what comes next. */
const labels = computed(() =>
  seasons.value.flatMap((s, i) => {
    const out = [{ x: s.dots[0]!.x, text: s.name, season: true }]
    const end = seasons.value[i + 1]?.dots[0]!.x ?? width.value
    let free = s.dots[0]!.x + s.name.length * 5.6 + 8
    s.dots.forEach((d, j) => {
      const starts = j > 0 && d.day.slice(0, 7) !== s.dots[j - 1]!.day.slice(0, 7)
      if (!starts || d.x < free || d.x + 26 > end) return
      out.push({ x: d.x, text: dateRange(d.day, d.day).split(' ')[0]!, season: false })
      free = d.x + 26
    })
    return out
  }),
)

// ---------------------------------------------------------------- pointing, dragging and keys
const strip = ref<HTMLElement>()
const line = ref<SVGSVGElement>()

/** `x` from the start of the line, as a distance from the left of what's in view. */
const inView = (x: number) => x + line.value!.getBoundingClientRect().left - strip.value!.getBoundingClientRect().left
function nearest(e: MouseEvent) {
  const x = e.clientX - line.value!.getBoundingClientRect().left
  return dots.value.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a))
}

const hovered = ref<{ day: string; left: number } | null>(null)
/** Where a mouse went down, and whether it has moved far enough since to be a drag. Fingers scroll by themselves. */
let from: { x: number; scroll: number } | null = null
const dragging = ref(false)

function onDown(e: PointerEvent) {
  dragging.value = false
  if (e.pointerType === 'mouse' && e.button === 0) from = { x: e.clientX, scroll: strip.value!.scrollLeft }
}
function onMove(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  if (!(e.buttons & 1)) from = null // Let go outside.
  if (from && Math.abs(e.clientX - from.x) > 4 && !dragging.value) {
    dragging.value = true
    strip.value!.setPointerCapture(e.pointerId)
  }
  if (from && dragging.value) {
    strip.value!.scrollLeft = from.scroll - (e.clientX - from.x)
    hovered.value = null
    return
  }
  const dot = nearest(e)
  hovered.value = { day: dot.day, left: inView(dot.x) }
}
const onUp = () => (from = null)
function onClick(e: MouseEvent) {
  if (!dragging.value) go(nearest(e).day, props.days)
  dragging.value = false
}
function onKey(e: KeyboardEvent) {
  const to = { ArrowLeft: index.value - 1, ArrowDown: index.value - 1, ArrowRight: index.value + 1, ArrowUp: index.value + 1, Home: 0, End: props.days.length - 1 }[e.key]
  if (to == null) return
  e.preventDefault()
  if (props.days[to]) go(props.days[to], props.days)
}

/** It starts at the latest ranking. Bring the one shown into view when it isn't. */
function reveal(behavior: ScrollBehavior) {
  const dot = dots.value[index.value]
  if (!dot || !strip.value) return
  const [at, room] = [inView(dot.x), strip.value.clientWidth]
  if (at < EDGE || at > room - EDGE) strip.value.scrollBy({ left: at - room / 2, behavior })
}
onMounted(() => reveal('instant'))
watch(index, () => reveal('smooth'), { flush: 'post' })

const arrow = 'inline-flex size-6 items-center justify-center rounded border border-slate-300 bg-surface text-slate-600 hover:bg-slate-50 hover:no-underline'
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
    <div class="flex items-center gap-1">
      <template v-for="s in [{ by: -1, sign: '‹', name: 'Previous rankings' }, { by: 1, sign: '›', name: 'Next rankings' }]" :key="s.by">
        <NuxtLink v-if="days[index + s.by]" :to="linkTo(days[index + s.by]!, days)" replace :class="arrow" :title="dayText(days[index + s.by]!)" :aria-label="s.name">{{ s.sign }}</NuxtLink>
        <span v-else :class="[arrow, 'pointer-events-none opacity-40']" aria-hidden="true">{{ s.sign }}</span>
      </template>
      <span class="ml-1.5 whitespace-nowrap text-slate-600">As of <strong class="font-semibold text-slate-900">{{ dayText(picked) }}</strong></span>
      <NuxtLink v-if="index < days.length - 1" :to="linkTo(days.at(-1)!, days)" replace class="ml-1.5">Latest</NuxtLink>
    </div>
    <div class="relative min-w-0 flex-1 basis-72">
      <!-- Laid out from the right, so that it starts at the latest without waiting for the page's script. -->
      <div
        ref="strip"
        class="flex flex-row-reverse overflow-x-auto rounded [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)] [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-navy-500"
        :class="dragging ? 'cursor-grabbing' : 'cursor-pointer'"
        role="slider"
        tabindex="0"
        aria-label="Day of the rankings"
        aria-valuemin="1"
        :aria-valuemax="days.length"
        :aria-valuenow="index + 1"
        :aria-valuetext="dayText(picked)"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @pointerleave="hovered = null"
        @scroll.passive="hovered = null"
        @click="onClick"
        @keydown="onKey"
      >
        <svg ref="line" :width="width" :height="HEIGHT" class="mr-auto block shrink-0 text-[11px] select-none" aria-hidden="true">
          <line v-for="s in seasons" :key="s.season" :x1="s.dots[0]!.x" :x2="s.dots.at(-1)!.x" :y1="MIDDLE" :y2="MIDDLE" class="stroke-slate-300" />
          <circle
            v-for="d in dots"
            :key="d.day"
            :cx="d.x"
            :cy="MIDDLE"
            :r="d.day === picked ? 6 : d.day === hovered?.day ? 5 : 3"
            class="stroke-page"
            :class="d.day === picked ? 'fill-navy-700' : d.day === hovered?.day ? 'fill-navy-500' : 'fill-slate-400'"
            stroke-width="1"
          />
          <text v-for="l in labels" :key="l.x" :x="l.x - 3" :y="HEIGHT - 3" :class="l.season ? 'fill-slate-700 font-semibold' : 'fill-slate-500'">{{ l.text }}</text>
        </svg>
      </div>
      <div
        v-if="hovered"
        class="pointer-events-none absolute bottom-full z-10 -translate-x-1/2 rounded border border-slate-200 bg-surface px-1.5 text-xs leading-5 whitespace-nowrap text-slate-900 shadow-md"
        :style="{ left: `${hovered.left}px` }"
      >
        {{ dayText(hovered.day) }}
      </div>
    </div>
  </div>
</template>
