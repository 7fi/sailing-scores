<script setup lang="ts">
import type { RankingLine } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { splitName } from '~~/shared/utils/names'
import { GRAPH_MOST, GRAPH_TOP, placeOn, rankingKey, stretches, type GraphYears } from '~~/shared/utils/rankingGraph'
import { isTeamList, type RankingList } from '~~/shared/utils/rankings'
import { spreadLabels } from '~~/shared/utils/spreadLabels'
import { teamColor } from '~/utils/progression'
import { useRankingGraph } from '~/services/rankings'

/**
 * A ranking over time: a line for everyone from week to week, 1st at the top, with their names where the lines end,
 * on the day shown. It has the top 50, or more with `top`. With `find` (rankingKey) it has them and the 10 above and
 * below. Going back further than a year, it has fewer of the rankings (graphDays).
 *
 * All the lines at once can't be followed, so one stands out and the rest are barely there: the first at the end, until
 * another is pointed at. A click keeps one, as does looking for it, and then another can be pointed at next to it.
 */
const props = defineProps<{
  list: RankingList
  day?: string
  /** The day of the first rankings there are. */
  firstDay: string
  years: GraphYears
  conference: string
  find: string | null
  top: number
}>()

const { data } = await useRankingGraph(
  () => props.list,
  () => ({
    day: props.day,
    years: props.years === '1' ? undefined : props.years,
    conference: props.conference || undefined,
    find: props.find || undefined,
    // For when they aren't on this list.
    top: props.top === GRAPH_TOP ? undefined : props.top,
  }),
)
/** What's drawn stays until the next has loaded. */
const graph = shallowRef(data.value)
watch(data, (d) => d && (graph.value = d))

const route = useRoute()
const yearsChoices = computed(() => [
  { label: '1 year', query: { years: undefined }, picked: props.years === '1' },
  { label: '4 years', query: { years: '4' }, picked: props.years === '4' },
  ...(isTeamList(props.list) ? [{ label: `Since ${props.firstDay.slice(0, 4)}`, query: { years: 'all' }, picked: props.years === 'all' }] : []),
])
const EVERY: Record<GraphYears, string> = { 1: 'Every week.', 4: 'The last rankings of each month.', all: 'The last rankings of each season. Hardly anyone raced in fall 2020.' }
const days = computed(() => graph.value?.days ?? [])
const end = computed(() => days.value.length - 1)
const from = computed(() => graph.value?.from ?? 1)
const to = computed(() => graph.value?.to ?? 1)
const shows = (place: number | null): place is number => place != null && place >= from.value && place <= to.value

/** Pairs go by their last names, since there's a line for each. */
const nameOf = (l: RankingLine) => (l.sailors.length > 1 ? l.sailors.map((s) => splitName(s.name).last || s.name).join(' / ') : (l.sailors[0]?.name ?? l.team.schoolName))
const fullName = (l: RankingLine) => l.sailors.map((s) => s.name).join(' and ') || l.team.schoolName

// ---------------------------------------------------------------- layout
const root = ref<HTMLElement>()
const width = useElementWidth(root, 1000)
const ROW = 17
/** Pairs have two names to fit. */
const labelW = computed(() => Math.round(Math.min(isTeamList(props.list) ? 190 : 230, width.value * (props.list === 'pairs' ? 0.46 : 0.37))))
const m = reactive({ top: 28, bottom: 26, left: 30, right: computed(() => labelW.value + 20) })
const { step, plotWidth, x, seasons } = useRankingAxis(days, width, m)
const right = computed(() => m.left + plotWidth.value)
/** A row for each place. Someone who has been all over the list gets a graph that fits on a screen instead. */
const plotH = computed(() => {
  const all = (to.value - from.value) * ROW
  return Math.max(ROW, graph.value?.found ? Math.min(all, 38 * ROW) : all)
})
const height = computed(() => m.top + plotH.value + m.bottom)
const y = (place: number) => Math.round((m.top + ((place - from.value) / Math.max(1, to.value - from.value)) * plotH.value) * 10) / 10

/** Places with a line across: the first, then round ones, as many as there's room for. */
const marks = computed(() => {
  const every = [5, 10, 20, 50, 100, 200].find((n) => (n / Math.max(1, to.value - from.value)) * plotH.value >= 60) ?? 500
  const round = Array.from({ length: Math.floor(to.value / every) }, (_, i) => (i + 1) * every).filter((k) => k - from.value >= every / 2)
  return [from.value, ...round]
})
/** Months between the seasons' names, where they fit. */
const months = computed(() => {
  const starts = new Set(seasons.value.map((s) => s.i))
  const out: { i: number; label: string }[] = []
  let free = 0
  days.value.forEach((day, i) => {
    const next = seasons.value.find((s) => s.i > i)
    if (starts.has(i)) free = x(i) + 28
    else if (day.slice(0, 7) !== days.value[i - 1]!.slice(0, 7) && x(i) >= free && x(i) + 24 <= (next ? x(next.i) : right.value + 20)) {
      out.push({ i, label: dateRange(day, day).split(' ')[0]! })
      free = x(i) + 28
    }
  })
  return out
})

const lines = computed(() =>
  (graph.value?.lines ?? []).map((line) => {
    const at = placeOn(line, end.value)
    return {
      line,
      key: rankingKey(line),
      name: nameOf(line),
      end: at,
      /** By where they end up, so that whoever ends up next to each other never looks alike. Gray if that's not on the graph. */
      color: shows(at) ? teamColor(at - 1) : 'var(--color-slate-500)',
      named: shows(at),
      // One ranking on its own is a line to itself, which draws a dot.
      path: stretches(line)
        .map((s) => `M${[...s, ...(s.length === 1 ? s : [])].map((p) => `${x(p.i)},${y(p.place)}`).join('L')}`)
        .join(''),
    }
  }),
)
type Line = (typeof lines.value)[number]
const byKey = computed(() => new Map(lines.value.map((l) => [l.key, l])))
const labels = computed(() =>
  spreadLabels(
    lines.value.filter((l) => l.named).map((l) => ({ ...l, target: y(l.end!) })),
    ROW,
    m.top,
    m.top + plotH.value,
  ),
)

// ---------------------------------------------------------------- interaction
const hover = shallowRef<{ key: string; i: number } | null>(null)
const labelHover = ref<string | null>(null)
const pointed = computed(() => hover.value?.key ?? labelHover.value)
/** The one that was pointed at last stays up. Without a name at its end there'd be no telling who it is. */
const last = ref<string | null>(null)
watch(pointed, (key) => key && byKey.value.get(key)?.named && (last.value = key))
const lookedFor = () => (graph.value?.found ? props.find : null)
const kept = ref(lookedFor())
let found = props.find
watch(graph, () => {
  hover.value = null
  if (found !== props.find || (kept.value && !byKey.value.has(kept.value))) kept.value = lookedFor()
  found = props.find
})
/** Drawn over the others: the one kept and the one pointed at, or else just one. */
const front = computed(() => {
  const keys = kept.value ? [kept.value, pointed.value] : [pointed.value ?? (byKey.value.has(last.value ?? '') ? last.value : labels.value[0]?.key)]
  return [...new Set(keys)].flatMap((key) => byKey.value.get(key ?? '') ?? [])
})
const isFront = (l: { key: string }) => front.value.some((f) => f.key === l.key)

function onPoint(e: PointerEvent) {
  const box = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect()
  const i = Math.min(end.value, Math.max(0, Math.round((e.clientX - box.left - m.left) / step.value)))
  const py = e.clientY - box.top
  let best: { key: string; away: number } | null = null
  for (const l of lines.value) {
    const place = placeOn(l.line, i)
    if (!shows(place)) continue
    const away = Math.abs(y(place) - py)
    if (!best || away < best.away) best = { key: l.key, away }
  }
  hover.value = best && { key: best.key, i }
}
/** Lifting a finger counts as leaving too, but what it tapped should stay up. */
const onLeave = (e: PointerEvent) => e.pointerType === 'mouse' && (hover.value = null)
/** A finger can't point without tapping, so its first tap on someone only points at them, and another keeps them. */
let firstTap = false
function onTap(e: PointerEvent) {
  const before = front.value
  onPoint(e)
  firstTap = e.pointerType !== 'mouse' && !before.some((l) => l.key === hover.value?.key)
}
function onTapName(e: PointerEvent, key: string) {
  firstTap = e.pointerType !== 'mouse' && !front.value.some((l) => l.key === key)
  hover.value = null
  labelHover.value = key
}
function onEnterName(e: PointerEvent, key: string | null) {
  if (e.pointerType === 'mouse') labelHover.value = key
}
function keep(key?: string) {
  if (key && !firstTap) kept.value = kept.value === key ? null : key
  firstTap = false
}
function onDocPointerDown(e: PointerEvent) {
  if (!root.value?.contains(e.target as Node)) hover.value = labelHover.value = null
}
onMounted(() => document.addEventListener('pointerdown', onDocPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointerDown))

const inList = computed(() => (props.conference ? ` in ${props.conference}` : ''))
const tip = computed(() => {
  const h = hover.value
  const l = h && byKey.value.get(h.key)
  const place = l && placeOn(l.line, h.i)
  if (!l || place == null) return null
  const before = placeOn(l.line, h.i - 1)
  const moved = before == null ? '' : before > place ? `, up ${before - place}` : before < place ? `, down ${place - before}` : ''
  /** On the side with more room, over the names if need be. */
  const flip = x(h.i) > width.value / 2
  return {
    l,
    day: dateRange(days.value[h.i]!, days.value[h.i]!, true),
    place: `${ordinal(place)}${inList.value}${moved}`,
    /** Gray lines have no name at the end that says where they are now. */
    now: l.named ? null : l.end == null ? 'Not ranked at the end' : `${ordinal(l.end)} at the end`,
    cx: x(h.i),
    style: {
      top: `${Math.max(0, y(place) - 34)}px`,
      [flip ? 'right' : 'left']: `${(flip ? width.value - x(h.i) : x(h.i)) + 12}px`,
      maxWidth: `${Math.min(240, Math.max(x(h.i), width.value - x(h.i)) - 16)}px`,
    },
  }
})
const summary = computed(() => {
  const top = labels.value.slice(0, 3).map((l) => `${ordinal(l.end!)} ${fullName(l.line)}`)
  return days.value.length ? `Places from ${dateRange(days.value[0]!, days.value[0]!, true)} to ${dateRange(days.value.at(-1)!, days.value.at(-1)!, true)}. At the end: ${top.join(', ')}.` : ''
})
const clip = useId()
const dots = (l: Line) => l.line.places.flatMap((place, k) => (place != null && (step.value >= 9 || hover.value?.i === l.line.start + k) ? [{ i: l.line.start + k, place }] : []))
</script>

<template>
  <section v-if="graph">
    <p v-if="!lines.length" class="text-[13px] text-slate-500">Nobody was ranked then.</p>
    <template v-else>
      <div class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <ToggleLinks label="How far back" :choices="yearsChoices" />
        <p class="min-w-60 flex-1 text-[13px] text-slate-600">
          {{ EVERY[years] }} Point at a line or a name to see how they did. Click it to keep it, and compare others with it.
        </p>
      </div>
      <div ref="root" class="relative overflow-hidden rounded border border-slate-200 bg-surface" :style="{ height: `${height}px` }">
        <svg :width="width" :height="height" class="block text-[11px] tabular-nums select-none" role="img" :aria-label="summary">
          <clipPath :id="clip"><rect :x="0" :y="m.top - ROW / 2" :width="width" :height="plotH + ROW" /></clipPath>
          <g shape-rendering="crispEdges">
            <line v-for="k in marks" :key="k" :x1="m.left" :x2="right" :y1="y(k)" :y2="y(k)" class="stroke-slate-100" />
            <line v-for="s in seasons.slice(1)" :key="s.label" :x1="x(s.i)" :x2="x(s.i)" :y1="m.top - 8" :y2="m.top + plotH + 8" class="stroke-slate-200" />
            <line v-if="tip" :x1="tip.cx" :x2="tip.cx" :y1="m.top - 8" :y2="m.top + plotH + 8" class="stroke-slate-300" />
          </g>
          <text v-for="k in marks" :key="`t${k}`" :x="m.left - 8" :y="y(k) + 4" text-anchor="end" class="fill-slate-500">{{ k }}</text>
          <!-- The top of a tall graph is far from the bottom, so both have the seasons. -->
          <template v-for="at in [14, height - 6]" :key="at">
            <template v-for="s in seasons" :key="s.label">
              <text v-if="s.named" :x="x(s.i) + (s.i ? 2 : 0)" :y="at" class="fill-slate-700 font-semibold">{{ s.label }}</text>
            </template>
            <text v-for="k in months" :key="k.i" :x="x(k.i)" :y="at" class="fill-slate-500">{{ k.label }}</text>
          </template>

          <g fill="none" stroke-linejoin="round" stroke-linecap="round" :clip-path="`url(#${clip})`">
            <g stroke-width="1.5" opacity="0.15">
              <template v-for="l in lines" :key="l.key">
                <path v-if="!isFront(l)" :d="l.path" :stroke="l.color" />
              </template>
            </g>
            <g v-for="l in front" :key="l.key" :stroke="l.color">
              <path :d="l.path" stroke-width="6" class="stroke-surface" />
              <path :d="l.path" stroke-width="3" />
              <circle
                v-for="d in dots(l)"
                :key="d.i"
                :cx="x(d.i)"
                :cy="y(d.place)"
                :r="hover?.key === l.key && hover.i === d.i ? 5 : 3"
                :fill="l.color"
                class="stroke-surface"
                stroke-width="1.5"
              />
            </g>
          </g>
          <path
            v-for="l in labels"
            :key="`c${l.key}`"
            :d="`M${right + 3},${l.target}L${right + 13},${l.at}`"
            fill="none"
            :stroke="l.color"
            :opacity="isFront(l) ? 0.8 : 0.15"
          />

          <!-- A little wider than the lines, so that the first and last days are easy to reach. -->
          <rect
            :x="m.left - 10"
            :y="m.top - ROW / 2"
            :width="plotWidth + 20"
            :height="plotH + ROW"
            fill="transparent"
            class="cursor-pointer"
            style="touch-action: pan-y"
            @pointermove="onPoint"
            @pointerdown="onTap"
            @pointerleave="onLeave"
            @click="keep(hover?.key)"
          />
        </svg>

        <!-- Who each line is, where it ends. -->
        <button
          v-for="l in labels"
          :key="l.key"
          type="button"
          class="absolute flex items-center gap-1 rounded-sm pr-1 text-left text-xs whitespace-nowrap"
          :class="[isFront(l) ? 'bg-slate-100 text-slate-900' : 'text-slate-600', { 'font-semibold': l.key === kept }]"
          :style="{ left: `${right + 14}px`, top: `${l.at - ROW / 2}px`, width: `${labelW}px`, height: `${ROW}px` }"
          :aria-pressed="l.key === kept"
          :title="fullName(l.line) + (l.line.sailors.length ? `, ${l.line.team.schoolName}` : '')"
          @pointerenter="onEnterName($event, l.key)"
          @pointerleave="onEnterName($event, null)"
          @pointerdown="onTapName($event, l.key)"
          @focus="labelHover = l.key"
          @blur="labelHover = null"
          @click="keep(l.key)"
        >
          <span class="h-3 w-1 shrink-0 rounded-full" :style="{ background: l.color, opacity: isFront(l) ? 1 : 0.35 }" />
          <span class="shrink-0 text-right font-semibold tabular-nums" :class="to > 99 ? 'w-6' : 'w-4'">{{ l.end }}</span>
          <TeamBurgee :slug="l.line.team.slug" size="xs" />
          <span class="min-w-0 truncate">{{ l.name }}</span>
        </button>

        <div
          v-if="tip"
          class="pointer-events-none absolute z-10 w-max rounded border border-slate-200 bg-surface px-2 py-1 text-xs leading-4 shadow-md"
          :style="tip.style"
        >
          <div class="text-[11px] font-semibold text-slate-500">{{ tip.day }}</div>
          <div class="flex items-center gap-1 font-medium text-slate-900">
            <span class="h-3 w-1 shrink-0 rounded-full" :style="{ background: tip.l.color }" />
            <TeamBurgee :slug="tip.l.line.team.slug" size="xs" />{{ fullName(tip.l.line) }}
          </div>
          <div class="text-slate-600 tabular-nums">{{ tip.place }}</div>
          <div v-if="tip.now" class="text-slate-500">{{ tip.now }}</div>
        </div>
      </div>
      <p v-if="!graph.found && graph.of > to" class="mt-1 text-[13px] text-slate-600">
        The top {{ to }} of {{ graph.of }}{{ inList }}.
        <NuxtLink v-if="to < GRAPH_MOST" :to="{ query: { ...route.query, top: String(Math.min(GRAPH_MOST, top + GRAPH_TOP)) } }" replace>Show 50 more</NuxtLink>
      </p>
    </template>
  </section>
</template>
