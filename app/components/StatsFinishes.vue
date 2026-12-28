<script setup lang="ts">
import type { SailorFinishes } from '~~/shared/types/api'
import { ordinal } from '~~/shared/utils/format'

/** How many races a sailor finished in each place, with those that have no place in a bar of their own at the end. */
const props = defineProps<{ finishes: SailorFinishes }>()

const root = ref<HTMLElement>()
const width = useElementWidth(root, 600)
const HEIGHT = 176
const m = { top: 10, right: 10, bottom: 20, left: 32 }
const plotHeight = HEIGHT - m.top - m.bottom
const round = (n: number) => Math.round(n * 10) / 10

const total = computed(() => props.finishes.places.reduce((a, b) => a + b, props.finishes.none))
const bars = computed(() => [
  ...props.finishes.places.map((races, i) => ({ key: i + 1, label: ordinal(i + 1), races, at: i, place: true })),
  // Half a bar further on: it isn't the place after last.
  ...(props.finishes.none ? [{ key: 0, label: 'Penalty or not finished', races: props.finishes.none, at: props.finishes.places.length + 0.5, place: false }] : []),
])
const slots = computed(() => bars.value.at(-1)!.at + 1)
const slot = computed(() => Math.min(26, Math.max(40, width.value - m.left - m.right) / slots.value))
const barWidth = computed(() => Math.max(2, slot.value - 2))
const x = (at: number) => round(m.left + at * slot.value + 1)
const right = computed(() => round(m.left + slots.value * slot.value))

/** Round numbers of races, at most four lines above the first. */
const ticks = computed(() => {
  const most = Math.max(...bars.value.map((b) => b.races))
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((s) => most / s <= 4) ?? 1000
  return Array.from({ length: Math.ceil(most / step) + 1 }, (_, i) => i * step)
})
const y = (races: number) => round(m.top + (1 - races / ticks.value.at(-1)!) * plotHeight)
/** Rounded at the top and square on the line. */
function shape(b: { at: number; races: number }) {
  const [left, top, w, bottom] = [x(b.at), y(b.races), round(barWidth.value), y(0)]
  const r = Math.min(4, w / 2, bottom - top)
  return `M${left},${bottom}V${round(top + r)}q0,${-r} ${r},${-r}h${round(w - 2 * r)}q${r},0 ${r},${r}V${bottom}Z`
}
/** First, then every fifth place, as far as there's room. */
const labels = computed(() => {
  const every = [5, 10, 20].find((n) => n * slot.value >= 34) ?? 50
  // The label at the end needs room too.
  const end = right.value - (props.finishes.none ? 72 : 0)
  return bars.value.filter((b) => b.place && (b.key === 1 || b.key % every === 0) && x(b.at) + barWidth.value / 2 < end)
})

const hovered = ref<number | null>(null)
const tip = computed(() => {
  const b = bars.value[hovered.value ?? -1]
  return b && { b, style: x(b.at) < width.value / 2 ? { left: `${round(x(b.at) + slot.value + 6)}px` } : { right: `${round(width.value - x(b.at) + 6)}px` } }
})
/** The bar in whose column the pointer is, however short the bar. */
function point(e: PointerEvent) {
  const at = (e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left - m.left) / slot.value
  const i = bars.value.findLastIndex((b) => b.at <= at)
  hovered.value = i < 0 || at > slots.value ? null : i
}
/** Lifting a finger counts as leaving too, but what it tapped should stay up. */
const onLeave = (e: PointerEvent) => e.pointerType === 'mouse' && (hovered.value = null)
const summary = computed(() => bars.value.filter((b) => b.races).map((b) => `${b.label} ${b.races}`).join(', '))
</script>

<template>
  <div ref="root" class="relative" @pointerleave="onLeave">
    <svg
      :width="width"
      :height="HEIGHT"
      class="block text-[11px] tabular-nums select-none"
      style="touch-action: pan-y"
      role="img"
      :aria-label="`Races in each place: ${summary}`"
      @pointermove="point"
      @pointerdown="point"
    >
      <g shape-rendering="crispEdges">
        <line v-for="t in ticks" :key="t" :x1="m.left" :x2="right" :y1="y(t)" :y2="y(t)" :class="t ? 'stroke-slate-100' : 'stroke-slate-300'" />
      </g>
      <text v-for="t in ticks" :key="`t${t}`" :x="m.left - 6" :y="y(t) + 4" text-anchor="end" class="fill-slate-500">{{ t }}</text>
      <template v-for="(b, i) in bars" :key="b.key">
        <path
          v-if="b.races"
          :d="shape(b)"
          :class="b.place ? 'fill-navy-500' : 'fill-slate-400'"
          :opacity="hovered == null || hovered === i ? undefined : 0.55"
        />
      </template>
      <text v-for="b in labels" :key="`l${b.key}`" :x="round(x(b.at) + barWidth / 2)" :y="HEIGHT - 5" text-anchor="middle" class="fill-slate-500">{{ b.label }}</text>
      <text v-if="finishes.none" :x="right" :y="HEIGHT - 5" text-anchor="end" class="fill-slate-500">No place</text>
    </svg>
    <div v-if="tip" class="pointer-events-none absolute top-1 z-10 w-max rounded border border-slate-200 bg-surface px-2 py-1 text-xs leading-4 shadow-md" :style="tip.style">
      <div class="text-[11px] font-semibold text-slate-500">{{ tip.b.label }}</div>
      <div class="text-slate-900 tabular-nums">{{ racesText(tip.b.races) }}<span class="text-slate-600">, {{ finePercent(tip.b.races, total) }}</span></div>
    </div>
  </div>
</template>
