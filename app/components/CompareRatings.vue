<script setup lang="ts">
import type { Rated, SailorRankings } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { listHeading, ratingMarks, ratingText, roleOf, type SailorList } from '~~/shared/utils/rankings'

/**
 * Two sailors' ratings over time on one chart, in a role both have been rated in (?role= picks one of several). Skippers
 * and crews are rated on different scales, so a skipper and a crew can't share one.
 */
const props = defineProps<{ names: { a: string; b: string }; rankings: { a: SailorRankings; b: SailorRankings } }>()
const SIDES = ['a', 'b'] as const

const route = useRoute()
const rolesOf = (who: 'a' | 'b') => props.rankings[who].roles
const lists = computed(() => rolesOf('a').map((r) => r.list).filter((list) => rolesOf('b').some((r) => r.list === list)))
const list = computed(() => lists.value.find((l) => roleOf(l) === route.query.role) ?? lists.value[0])
const choices = computed(() => lists.value.map((l, i) => ({ label: listHeading(l), query: { role: i ? roleOf(l) : undefined }, picked: l === list.value })))
/** Why there's nothing to draw. */
const none = computed(() => {
  const rated = (who: 'a' | 'b') => rolesOf(who).map((r) => ({ skippers: 'a skipper', crews: 'a crew', singlehanded: 'a singlehanded sailor' })[r.list])
  const [a, b] = [rated('a'), rated('b')]
  if (!a.length && !b.length) return 'Neither has been in the rankings.'
  if (!a.length || !b.length) return `Only ${props.names[a.length ? 'a' : 'b']} has been in the rankings.`
  return `${props.names.a} is rated as ${a.join(' and ')} and ${props.names.b} as ${b.join(' and ')}, on different scales.`
})

type Point = Rated & { day: string }
const history = computed(() => {
  const of = (who: 'a' | 'b'): Point[] => rolesOf(who).find((r) => r.list === list.value)?.history ?? []
  return { a: of('a'), b: of('b') }
})
const days = computed(() => {
  const all = [...new Set([...props.rankings.a.days, ...props.rankings.b.days])].sort()
  const used = [...history.value.a, ...history.value.b].map((h) => h.day).sort()
  return all.slice(all.indexOf(used[0]!), all.indexOf(used.at(-1)!) + 1)
})

const root = ref<HTMLElement>()
const width = useElementWidth(root, 880)
const m = { top: 8, right: 12, bottom: 20, left: 44 }
const HEIGHT = 200
const { plotWidth, x, seasons } = useRankingAxis(days, width, m)
const marks = computed(() => {
  const all = [...history.value.a, ...history.value.b]
  return ratingMarks(Math.min(...all.map((h) => h.rating - h.margin)), Math.max(...all.map((h) => h.rating + h.margin)))
})
const y = (rating: number) => {
  const [low, high] = [marks.value[0]!, marks.value.at(-1)!]
  return Math.round((m.top + ((high - rating) / (high - low)) * (HEIGHT - m.top - m.bottom)) * 10) / 10
}
/** Rankings in a row, without a gap where they weren't rated. */
const lines = computed(() =>
  SIDES.flatMap((who) => {
    const out: (Point & { i: number })[][] = []
    for (const h of history.value[who]) {
      const p = { ...h, i: days.value.indexOf(h.day) }
      if (out.at(-1)?.at(-1)?.i === p.i - 1) out.at(-1)!.push(p)
      else out.push([p])
    }
    return out.map((s) => ({
      key: `${who}${s[0]!.i}`,
      color: compareColors[who],
      line: `M${s.map((p) => `${x(p.i)},${y(p.rating)}`).join('L')}`,
      band: `M${[...s.map((p) => `${x(p.i)},${y(p.rating + p.margin)}`), ...s.toReversed().map((p) => `${x(p.i)},${y(p.rating - p.margin)}`)].join('L')}Z`,
    }))
  }),
)

const hovered = ref<number | null>(null)
/** Lifting a finger counts as leaving too, but what it tapped should stay up. */
const onLeave = (e: PointerEvent) => e.pointerType === 'mouse' && (hovered.value = null)
function onPoint(e: PointerEvent) {
  const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left
  hovered.value = days.value.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0)
}
/** A dot on each line where the pointer is, or at its end. */
const dots = computed(() =>
  SIDES.flatMap((who) => {
    const h = hovered.value == null ? history.value[who].at(-1) : history.value[who].find((p) => p.day === days.value[hovered.value!])
    return h ? [{ who, ...h, x: x(days.value.indexOf(h.day)), y: y(h.rating) }] : []
  }),
)
const tipStyle = computed(() => {
  const at = x(hovered.value ?? 0)
  return at < width.value / 2 ? { left: `${at + 10}px` } : { right: `${width.value - at + 10}px` }
})
const text = (h: Point) => `${ratingText(h.rating, list.value as SailorList)} ±${Math.round(h.margin)}${h.position ? `, ${ordinal(h.position)}` : ''}`
const legend = computed(() => SIDES.map((who) => ({ who, last: history.value[who].at(-1) })))
</script>

<template>
  <section>
    <SectionHeading>Ratings<span v-if="list" class="font-normal normal-case">as {{ listHeading(list).toLowerCase() }}</span></SectionHeading>
    <p v-if="!list" class="text-[13px] text-slate-600">{{ none }}</p>
    <div v-else class="rounded border border-slate-200 bg-surface pt-1.5 pb-0.5">
      <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 px-2.5 text-[13px]">
        <ul class="flex flex-wrap gap-x-4">
          <li v-for="l in legend" :key="l.who" class="flex items-center gap-1.5 tabular-nums">
            <span class="h-0.5 w-3.5 rounded" :style="{ background: compareColors[l.who] }" />{{ names[l.who] }}
            <span v-if="l.last" class="text-slate-600">{{ text(l.last) }}<template v-if="l.last.day !== days.at(-1)"> on {{ dateRange(l.last.day, l.last.day, true) }}</template></span>
          </li>
        </ul>
        <ToggleLinks v-if="lists.length > 1" label="Place in the boat" :choices="choices" />
      </div>
      <div ref="root" class="relative mt-1" @pointerleave="onLeave">
        <svg
          :width="width"
          :height="HEIGHT"
          class="block text-[11px] tabular-nums select-none"
          style="touch-action: pan-y"
          role="img"
          :aria-label="`Ratings over time. ${legend.map((l) => `${names[l.who]}: ${l.last ? text(l.last) : 'none'}`).join('. ')}`"
          @pointermove="onPoint"
          @pointerdown="onPoint"
        >
          <g shape-rendering="crispEdges">
            <line v-for="k in marks" :key="k" :x1="m.left" :x2="m.left + plotWidth" :y1="y(k)" :y2="y(k)" class="stroke-slate-100" />
            <line v-for="s in seasons.slice(1)" :key="s.label" :x1="x(s.i)" :x2="x(s.i)" :y1="m.top" :y2="HEIGHT - m.bottom + 4" class="stroke-slate-200" />
            <line v-if="hovered != null" :x1="x(hovered)" :x2="x(hovered)" :y1="m.top" :y2="HEIGHT - m.bottom" class="stroke-slate-400" />
          </g>
          <text v-for="k in marks" :key="`t${k}`" :x="m.left - 10" :y="y(k) + 4" text-anchor="end" class="fill-slate-500">{{ ratingText(k, list) }}</text>
          <template v-for="s in seasons" :key="`n${s.label}`">
            <text v-if="s.named" :x="x(s.i) + 2" :y="HEIGHT - 5" class="fill-slate-500">{{ s.label }}</text>
          </template>
          <path v-for="l in lines" :key="`b${l.key}`" :d="l.band" :fill="l.color" opacity="0.12" />
          <path v-for="l in lines" :key="l.key" :d="l.line" fill="none" :stroke="l.color" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          <circle v-for="d in dots" :key="d.who" :cx="d.x" :cy="d.y" r="5" :fill="compareColors[d.who]" class="stroke-surface" stroke-width="2" />
        </svg>
        <div v-if="hovered != null" class="pointer-events-none absolute top-1 z-10 w-max rounded border border-slate-200 bg-surface px-2 py-1 text-xs leading-4 shadow-md" :style="tipStyle">
          <div class="text-[11px] font-semibold text-slate-500">{{ dateRange(days[hovered]!, days[hovered]!, true) }}</div>
          <div v-for="d in dots" :key="d.who" class="flex items-center gap-1.5 tabular-nums">
            <span class="h-0.5 w-2.5 rounded" :style="{ background: compareColors[d.who] }" /><span class="font-medium">{{ text(d) }}</span><span class="text-slate-600">{{ names[d.who] }}</span>
          </div>
          <div v-if="!dots.length" class="text-slate-600">Neither was rated then</div>
        </div>
      </div>
      <p class="px-2.5 pb-1 text-xs text-slate-500">Shaded: where each rating is likely to be. Where the two overlap a lot, the order could be the other way round.</p>
    </div>
  </section>
</template>
