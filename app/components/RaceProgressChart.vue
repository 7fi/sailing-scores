<script setup lang="ts">
import type { Progression } from '~~/shared/scoring/progression'
import type { RegattaSummary, StandingRow } from '~~/shared/types/api'
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { ordinal, pts } from '~~/shared/utils/format'
import { runningTotals, stepLabel, teamColor, type ProgressView } from '~/utils/progression'

/**
 * How the regatta unfolded, after techscore's chart: one column per division race, the
 * running leader along the top and last place along the bottom. Each column is scaled
 * between those two on its own, so the first races are as readable as the last, and the
 * gaps within a column are in proportion to the points between teams.
 */
const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[]; progression: Progression }>()

const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount) as Division[])
const view = ref<ProgressView>('all')
const views = computed(() => [
  { key: 'all' as ProgressView, label: 'All divisions' },
  ...divisions.value.map((d) => ({ key: d as ProgressView, label: `${d} Division` })),
])

const standingById = computed(() => new Map(props.standings.map((s) => [s.entryId, s])))
/** Colors follow the team (its overall place), so switching divisions doesn't repaint anyone. */
const colorById = computed(() => new Map(props.standings.map((s, i) => [s.entryId, teamColor(i)])))
const repeatedSchools = computed(() => {
  const seen = new Map<string, number>()
  for (const s of props.standings) seen.set(s.team.slug, (seen.get(s.team.slug) ?? 0) + 1)
  return new Set([...seen].filter(([, n]) => n > 1).map(([slug]) => slug))
})
/** "UC Santa Barbara 1" for a boat named "Gauchos 1": the number is what tells them apart. */
const nameOf = (s: StandingRow) => {
  if (!repeatedSchools.value.has(s.team.slug)) return s.team.schoolName
  return `${s.team.schoolName} ${s.entryName.match(/\d+$/)?.[0] ?? s.entryName}`
}

const round1 = (x: number) => Math.round(x * 10) / 10
const run = computed(() => runningTotals(props.progression, view.value))
const steps = computed(() => run.value.steps)

const series = computed(() => {
  const v = view.value
  const rows = props.standings.map((standing) => ({ standing, points: run.value.totals.get(standing.entryId) ?? [] }))
  const sorted = steps.value.map((_, i) => rows.map((r) => r.points[i]!).sort((a, b) => a - b))
  return rows
    .map(({ standing, points }) => {
      const rank = points.map((p, i) => sorted[i]!.filter((o) => o < p).length + 1)
      return {
        entryId: standing.entryId,
        standing,
        name: nameOf(standing),
        color: colorById.value.get(standing.entryId)!,
        points,
        behind: points.map((p, i) => round1(p - sorted[i]![0]!)),
        /** 0 for the leader, 1 for last place, in proportion to points between. */
        depth: points.map((p, i) => {
          const range = sorted[i]!.at(-1)! - sorted[i]![0]!
          return range ? (p - sorted[i]![0]!) / range : 0
        }),
        margin: points.map((p, i) => round1((sorted[i]![1] ?? p) - p)),
        rank,
        tied: points.map((p, i) => sorted[i]!.filter((o) => o === p).length > 1),
        position: (v === 'all' ? standing.position : standing.divisions[v]?.position) ?? rank.at(-1) ?? 0,
      }
    })
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
})
type Series = (typeof series.value)[number]
const byId = computed(() => new Map(series.value.map((s) => [s.entryId, s])))

/**
 * One sentence on the story, counted over whole races (after every division has sailed it),
 * not single division races.
 */
const summary = computed(() => {
  const list = series.value
  const [winner, second] = list
  if (!winner || !second || !steps.value.length) return null
  const ends = steps.value.flatMap((s, i) => (steps.value[i + 1]?.number !== s.number ? [i] : []))
  const n = ends.length
  const leads = (s: Series, i: number) => s.behind[i] === 0
  const ledAfter = ends.filter((i) => leads(winner, i)).length
  let changes = 0
  let leader: number | null = null
  for (const i of ends) {
    const front = list.filter((s) => leads(s, i))
    if (front.length !== 1) continue
    if (leader != null && front[0]!.entryId !== leader) changes++
    leader = front[0]!.entryId
  }
  const margin = round1(second.points.at(-1)! - winner.points.at(-1)!)
  const races = (k: number) => `${k} ${k === 1 ? 'race' : 'races'}`
  const points = `${pts(margin)} ${margin === 1 ? 'point' : 'points'}`
  const where = view.value === 'all' ? '' : ` ${view.value} Division`
  const head =
    props.regatta.status === 'final'
      ? `${winner.name} led${where} after ${ledAfter} of ${races(n)} and won${where ? ' it' : ''} ${margin ? `by ${points}` : 'on a tiebreak'}.`
      : margin
        ? `${winner.name} leads${where} by ${points} after ${races(n)}.`
        : `${winner.name} is tied for the lead${where} after ${races(n)}.`
  return changes ? `${head} The lead changed hands ${changes === 1 ? 'once' : `${changes} times`}.` : head
})

// ---------------------------------------------------------------- layout

const root = ref<HTMLElement>()
const width = useElementWidth(root)
const rowH = 18
const labelW = computed(() => Math.round(Math.min(210, Math.max(120, width.value * 0.34))))
const m = computed(() => ({ top: 10, right: labelW.value + 22, bottom: 26, left: 14 }))
const plotH = computed(() => Math.max(180, (series.value.length - 1) * rowH))
const plotW = computed(() => Math.max(80, width.value - m.value.left - m.value.right))
const height = computed(() => plotH.value + m.value.top + m.value.bottom)
const plotRight = computed(() => m.value.left + plotW.value)
const x = (i: number) => m.value.left + (steps.value.length > 1 ? (i / (steps.value.length - 1)) * plotW.value : plotW.value / 2)
const y = (depth: number) => m.value.top + depth * plotH.value
/** Thin the race labels when there are more than fit. */
const xEvery = computed(() => Math.max(1, Math.ceil(steps.value.length / (plotW.value / 26))))
const dots = computed(() => plotW.value / Math.max(1, steps.value.length) >= 9)

const path = (s: Series) => s.depth.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d).toFixed(1)}`).join('')

/** End labels, pushed apart so none overlap, then back up if they run off the bottom. */
const labels = computed(() => {
  const gap = rowH
  const items = series.value
    .map((s) => ({ s, target: y(s.depth.at(-1) ?? 0), at: 0 }))
    .sort((a, b) => a.target - b.target || a.s.position - b.s.position)
  let prev = -Infinity
  for (const it of items) prev = it.at = Math.max(it.target, prev + gap)
  let next = m.value.top + plotH.value + gap
  for (const it of [...items].reverse()) next = it.at = Math.min(it.at, next - gap)
  return items
})

// ---------------------------------------------------------------- interaction

const hover = shallowRef<{ entryId: number; step: number } | null>(null)
const labelHover = ref<number | null>(null)
const pinned = ref<number | null>(null)
const activeId = computed(() => hover.value?.entryId ?? labelHover.value ?? pinned.value)
watch(view, () => (hover.value = null))

function onPlotPointer(e: PointerEvent) {
  const box = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect()
  const px = e.clientX - box.left
  const py = e.clientY - box.top
  const last = steps.value.length - 1
  const step = Math.min(last, Math.max(0, Math.round(((px - m.value.left) / plotW.value) * last)))
  let best: Series | undefined
  for (const s of series.value) {
    if (!best || Math.abs(y(s.depth[step]!) - py) < Math.abs(y(best.depth[step]!) - py)) best = s
  }
  if (best) hover.value = { entryId: best.entryId, step }
}
function onPlotLeave(e: PointerEvent) {
  // A tap's pointerleave follows straight after it: keep its tooltip until the next tap.
  if (e.pointerType !== 'touch') hover.value = null
}
function onDocPointerDown(e: PointerEvent) {
  if (!root.value?.contains(e.target as Node)) hover.value = null
}
onMounted(() => document.addEventListener('pointerdown', onDocPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointerDown))

const tip = computed(() => {
  const h = hover.value
  const s = h && byId.value.get(h.entryId)
  if (!h || !s) return null
  const i = h.step
  const place = `${s.tied[i] ? 'T-' : ''}${ordinal(s.rank[i]!)}`
  const gap = s.behind[i] ? `${pts(s.behind[i])} behind` : s.tied[i] ? 'tied for the lead' : `leads by ${pts(s.margin[i])}`
  const flip = x(i) + 12 + 200 > plotRight.value
  return {
    s,
    race: stepLabel(steps.value[i]!, view.value),
    line: `${place} · ${pts(s.points[i])} pts · ${gap}`,
    cx: x(i),
    cy: y(s.depth[i]!),
    left: flip ? undefined : x(i) + 12,
    right: flip ? width.value - x(i) + 12 : undefined,
    top: Math.max(0, y(s.depth[i]!) - 34),
  }
})
</script>

<template>
  <section>
    <div class="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <SectionHeading>Race by race</SectionHeading>
      <nav v-if="divisions.length > 1" class="mb-1 inline-flex overflow-hidden rounded border border-slate-300 text-xs" aria-label="Division">
        <button
          v-for="v in views"
          :key="v.key"
          type="button"
          class="border-l border-slate-300 px-2 py-px first:border-l-0"
          :class="v.key === view ? 'bg-brand text-white' : 'bg-surface text-slate-700 hover:bg-slate-50'"
          :aria-pressed="v.key === view"
          @click="view = v.key"
        >
          {{ v.label }}
        </button>
      </nav>
    </div>
    <p v-if="summary" class="mb-1.5 text-[13px] text-slate-700">{{ summary }}</p>

    <div ref="root" class="relative overflow-hidden rounded border border-slate-200 bg-surface" :style="{ height: `${height + 8}px` }">
      <svg
        :width="width"
        :height="height"
        class="mt-2 block text-[11px] tabular-nums select-none"
        role="img"
        :aria-label="`Running standings after each race${summary ? `. ${summary}` : ''}`"
      >
        <!-- A hairline per race, and the race names under them. -->
        <g>
          <template v-for="(s, i) in steps" :key="i">
            <line :x1="x(i)" :x2="x(i)" :y1="m.top" :y2="m.top + plotH" class="stroke-slate-100" shape-rendering="crispEdges" />
            <text
              v-if="i === steps.length - 1 || (i % xEvery === 0 && steps.length - 1 - i >= xEvery)"
              :x="x(i)"
              :y="m.top + plotH + 18"
              text-anchor="middle"
              class="fill-slate-500"
              >{{ stepLabel(s, view) }}</text
            >
          </template>
          <line v-if="tip" :x1="tip.cx" :x2="tip.cx" :y1="m.top" :y2="m.top + plotH" class="stroke-slate-300" shape-rendering="crispEdges" />
        </g>

        <!-- Lines, connectors to the labels, and race dots. The active team is drawn last. -->
        <g fill="none" stroke-linejoin="round" stroke-linecap="round">
          <g v-for="s in series" :key="s.entryId" :stroke="s.color" :opacity="activeId == null ? 1 : 0.15">
            <path :d="path(s)" stroke-width="2" />
            <template v-if="dots">
              <circle v-for="(d, i) in s.depth" :key="i" :cx="x(i)" :cy="y(d)" r="2.5" :fill="s.color" stroke="none" />
            </template>
          </g>
          <path
            v-for="l in labels"
            :key="`c${l.s.entryId}`"
            :d="`M${plotRight + 3},${l.target}L${plotRight + 14},${l.at}`"
            stroke-width="1"
            :stroke="l.s.color"
            :opacity="activeId == null || activeId === l.s.entryId ? 0.6 : 0.15"
          />
          <g v-if="activeId != null && byId.get(activeId)" :stroke="byId.get(activeId)!.color">
            <path :d="path(byId.get(activeId)!)" stroke-width="3" />
            <circle
              v-for="(d, i) in byId.get(activeId)!.depth"
              :key="i"
              :cx="x(i)"
              :cy="y(d)"
              :r="hover?.step === i ? 5 : 3.5"
              :fill="byId.get(activeId)!.color"
              class="stroke-surface"
              stroke-width="1.5"
            />
          </g>
        </g>

        <!-- Hit area, a little wider than the plot so the first and last races are easy to reach. -->
        <rect
          :x="m.left - 10"
          :y="0"
          :width="plotW + 20"
          :height="m.top + plotH + 8"
          fill="transparent"
          class="cursor-crosshair"
          style="touch-action: pan-y"
          @pointermove="onPlotPointer"
          @pointerdown="onPlotPointer"
          @pointerleave="onPlotLeave"
        />
      </svg>

      <!-- End labels: color, final place, burgee, team, points. The svg's 8px top margin centres each 18px label on its line. -->
      <button
        v-for="l in labels"
        :key="l.s.entryId"
        type="button"
        class="absolute flex items-center gap-1 rounded-sm pr-1 text-left text-xs whitespace-nowrap"
        :class="[
          activeId == null || l.s.entryId === activeId ? 'text-slate-800' : 'text-slate-400',
          l.s.entryId === activeId && 'bg-slate-100',
          l.s.entryId === pinned && 'font-semibold',
        ]"
        :style="{ left: `${plotRight + 16}px`, top: `${l.at - 1}px`, width: `${labelW}px`, height: `${rowH}px` }"
        :aria-pressed="l.s.entryId === pinned"
        :title="`${l.s.name}: ${pts(l.s.points.at(-1))} pts`"
        @pointerenter="labelHover = l.s.entryId"
        @pointerleave="labelHover = null"
        @focus="labelHover = l.s.entryId"
        @blur="labelHover = null"
        @click="pinned = pinned === l.s.entryId ? null : l.s.entryId"
      >
        <span class="h-3 w-1 shrink-0 rounded-full" :style="{ background: l.s.color, opacity: activeId == null || l.s.entryId === activeId ? 1 : 0.3 }" />
        <span class="w-4 shrink-0 text-right font-semibold tabular-nums">{{ l.s.position }}</span>
        <TeamBurgee :slug="l.s.standing.team.slug" size="xs" />
        <span class="min-w-0 truncate">{{ l.s.name }}</span>
        <span v-if="labelW >= 160" class="ml-auto pl-1 text-slate-500 tabular-nums">{{ pts(l.s.points.at(-1)) }}</span>
      </button>

      <div
        v-if="tip"
        class="pointer-events-none absolute z-10 w-max max-w-52 rounded border border-slate-200 bg-surface px-2 py-1 text-xs leading-4 shadow-md"
        :style="{ top: `${tip.top + 8}px`, left: tip.left != null ? `${tip.left}px` : undefined, right: tip.right != null ? `${tip.right}px` : undefined }"
      >
        <div class="text-[11px] font-semibold text-slate-500">After race {{ tip.race }}</div>
        <div class="flex items-center gap-1 font-medium text-slate-900">
          <span class="h-3 w-1 shrink-0 rounded-full" :style="{ background: tip.s.color }" />
          <TeamBurgee :slug="tip.s.standing.team.slug" size="xs" />{{ tip.s.name }}
        </div>
        <div class="text-slate-600 tabular-nums">{{ tip.line }}</div>
      </div>
    </div>
    <p class="mt-1 text-xs text-slate-500">
      Running leader at the top, last place at the bottom; the gaps between are in proportion to points. Hover a line or pick
      a team to follow it.
    </p>
  </section>
</template>
