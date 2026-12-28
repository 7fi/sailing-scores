<script setup lang="ts">
import type { SailorStatsGroup } from '~~/shared/types/api'
import { seasonName } from '~~/shared/utils/format'
import { recordText } from '~~/shared/utils/teamRacing'

/**
 * How a sailor did season by season: a dot for each, and shaded where the true number probably is. The line joins
 * only seasons with enough races to say something. A click shows one season. The table beside it has the numbers.
 */
const props = defineProps<{ seasons: SailorStatsGroup[]; team: boolean; average?: number; picked?: string }>()
const emit = defineEmits<{ pick: [season: string] }>()

const root = ref<HTMLElement>()
const width = useElementWidth(root, 600)
const HEIGHT = 176
const m = { top: 10, right: 12, bottom: 20, left: 38 }
const plot = computed(() => ({ width: Math.max(40, width.value - m.left - m.right), height: HEIGHT - m.top - m.bottom }))
const round = (n: number) => Math.round(n * 10) / 10
/** Each season has a column of the same width, up to a point: three seasons shouldn't be a screen apart. */
const step = computed(() => Math.min(130, plot.value.width / props.seasons.length))
const x = (i: number) => round(m.left + (i + 0.5) * step.value)
const y = (share: number) => round(m.top + (1 - share) * plot.value.height)
const right = computed(() => round(m.left + step.value * props.seasons.length))

const points = computed(() => props.seasons.map((s, i) => ({ ...s, i, few: s.races < FEW_RACES })))
const line = computed(() => points.value.filter((p) => !p.few).map((p) => `${x(p.i)},${y(p.share)}`).join(' '))
const band = computed(() => Math.min(18, Math.max(4, step.value * 0.45)))

const hovered = ref<number | null>(null)
const tip = computed(() => {
  const p = points.value[hovered.value ?? -1]
  return p && { p, style: x(p.i) < width.value / 2 ? { left: `${x(p.i) + 12}px` } : { right: `${width.value - x(p.i) + 12}px` } }
})
const at = (e: PointerEvent | MouseEvent) => {
  const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left
  return Math.min(props.seasons.length - 1, Math.max(0, Math.floor((px - m.left) / step.value)))
}
/** Lifting a finger counts as leaving too, but what it tapped should stay up. */
const onLeave = (e: PointerEvent) => e.pointerType === 'mouse' && (hovered.value = null)
const summary = computed(() => points.value.map((p) => `${seasonName(p.key)} ${percent(p.share)} in ${racesText(p.races)}`).join(', '))
</script>

<template>
  <div ref="root" class="relative" @pointerleave="onLeave">
    <svg
      :width="width"
      :height="HEIGHT"
      class="block cursor-pointer text-[11px] tabular-nums select-none"
      style="touch-action: pan-y"
      role="img"
      :aria-label="`${team ? 'Races won' : 'Boats beaten'} by season: ${summary}`"
      @pointermove="hovered = at($event)"
      @pointerdown="hovered = at($event)"
      @click="emit('pick', seasons[at($event)]!.key)"
    >
      <g shape-rendering="crispEdges">
        <line v-for="k in [0, 0.25, 0.5, 0.75, 1]" :key="k" :x1="m.left" :x2="right" :y1="y(k)" :y2="y(k)" class="stroke-slate-100" />
      </g>
      <text v-for="k in [0, 0.5, 1]" :key="`t${k}`" :x="m.left - 6" :y="y(k) + 4" text-anchor="end" class="fill-slate-500">{{ percent(k) }}</text>
      <line v-if="average != null" :x1="m.left" :x2="right" :y1="y(average)" :y2="y(average)" class="stroke-slate-400" stroke-width="1.5" stroke-dasharray="6 4" />
      <rect
        v-for="p in points"
        :key="`b${p.key}`"
        :x="round(x(p.i) - band / 2)"
        :y="y(p.high)"
        :width="round(band)"
        :height="round(y(p.low) - y(p.high))"
        rx="3"
        :class="p.i === hovered || p.key === picked ? 'fill-navy-500/40' : 'fill-navy-500/20'"
      />
      <polyline :points="line" fill="none" class="stroke-navy-500" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <template v-for="p in points" :key="`d${p.key}`">
        <circle v-if="p.few" :cx="x(p.i)" :cy="y(p.share)" r="3.5" class="fill-surface stroke-navy-500" stroke-width="2" />
        <circle v-else :cx="x(p.i)" :cy="y(p.share)" r="5" class="fill-navy-500 stroke-surface" stroke-width="2" />
        <text :x="x(p.i)" :y="HEIGHT - 5" text-anchor="middle" :class="p.key === picked ? 'fill-slate-900 font-semibold' : 'fill-slate-500'">{{ p.key.toUpperCase() }}</text>
      </template>
    </svg>
    <div v-if="tip" class="pointer-events-none absolute top-1 z-10 w-max rounded border border-slate-200 bg-surface px-2 py-1 text-xs leading-4 shadow-md" :style="tip.style">
      <div class="text-[11px] font-semibold text-slate-500">{{ seasonName(tip.p.key) }}</div>
      <div class="text-slate-900 tabular-nums">{{ team ? 'Won' : 'Beat' }} {{ percent(tip.p.share) }}<span class="text-slate-600">, likely {{ percent(tip.p.low) }} to {{ percent(tip.p.high) }}</span></div>
      <div class="text-slate-600 tabular-nums">
        <template v-if="tip.p.record">{{ recordText(tip.p.record) }}</template><template v-else>Average place {{ tip.p.place!.toFixed(1) }} of {{ Math.round(tip.p.fleet!) }}</template>, {{ racesText(tip.p.races) }}
      </div>
    </div>
  </div>
</template>
