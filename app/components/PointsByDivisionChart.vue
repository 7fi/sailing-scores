<script setup lang="ts">
import type { RegattaSummary, StandingRow } from '~~/shared/types/api'
import { DIVISIONS, type Division } from '~~/shared/scoring/types'
import { ordinal, pts } from '~~/shared/utils/format'
import { divisionFills } from '~/utils/labels'

/**
 * Where each team's points came from: one bar per team in finishing order, split by division,
 * with team penalties in grey. A short segment is a division that sailed well.
 *
 * "Total" stacks the divisions from the left, which shows the gaps between teams. The other
 * view gives each division its own baseline, which shows the gaps between divisions: two
 * divisions grow outwards from a shared centre line, three or more get a column each.
 */
const props = defineProps<{ regatta: RegattaSummary; standings: StandingRow[] }>()

const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount) as Division[])
const rows = computed(() =>
  props.standings
    .filter((s) => s.points != null)
    .map((s) => {
      const segments = divisions.value.map((d) => {
        const r = s.divisions[d]
        return { division: d, points: r ? r.points - r.penaltyPoints : 0, penalty: r?.penaltyPoints ?? 0, position: r?.position ?? null }
      })
      const penalty = segments.reduce((sum, g) => sum + g.penalty, 0)
      return { standing: s, segments, penalty, total: s.points! }
    }),
)

const view = ref<'total' | 'split'>('total')
const views = computed(() => [
  { key: 'total' as const, label: 'Total' },
  { key: 'split' as const, label: divisions.value.length === 2 ? divisions.value.join(' vs ') : 'By division' },
])
const paired = computed(() => view.value === 'split' && divisions.value.length === 2)

/** Each division's room in the split view: enough for its highest score, on one scale for all. */
const columns = computed(() => {
  const widths = divisions.value.map((_, i) => Math.max(1, ...rows.value.map((r) => r.segments[i]!.points + r.segments[i]!.penalty)))
  const gutter = divisions.value.length > 2 ? widths.reduce((a, b) => a + b, 0) * 0.03 : 0
  let start = 0
  return widths.map((width) => {
    const column = { start, width }
    start += width + gutter
    return column
  })
})
/** Points across the full width of the plot. */
const span = computed(() => {
  const last = columns.value.at(-1)!
  return view.value === 'total' ? Math.max(1, ...rows.value.map((r) => r.total)) : last.start + last.width
})
const pct = (v: number) => `${(v / span.value) * 100}%`
/** Numbers go inside a segment only when it's wide enough to hold them. */
const plot = ref<HTMLElement>()
const plotWidth = useElementWidth(plot, 400)
const fits = (v: number) => (v / span.value) * plotWidth.value >= pts(v).length * 6.5 + 4

interface Bar { key: string; label: string; start: number; points: number; fill?: string }
const bars = (r: (typeof rows.value)[number]): Bar[] => {
  const out: Bar[] = []
  const add = (key: string, label: string, start: number, points: number, fill?: string) => {
    if (points) out.push({ key, label, start, points, fill })
  }
  if (view.value === 'total') {
    let at = 0
    for (const g of r.segments) {
      add(g.division, g.division, at, g.points, divisionFills[g.division])
      at += g.points
    }
    add('penalty', 'Penalties', at, r.penalty)
    return out
  }
  r.segments.forEach((g, i) => {
    const { start, width } = columns.value[i]!
    // The first of a pair grows left from the centre line; its penalties go on the far end.
    const leftward = paired.value && i === 0
    add(g.division, g.division, leftward ? start + width - g.points : start, g.points, divisionFills[g.division])
    add(`penalty${g.division}`, `${g.division} penalties`, leftward ? start + width - g.points - g.penalty : start + g.points, g.penalty)
  })
  return out
}

/** Which of two divisions sailed better, and by how much. Team penalties aren't sailing, so they're left out. */
const better = (r: (typeof rows.value)[number]) => {
  const [a, b] = r.segments
  if (!a?.points || !b?.points) return '–'
  const gap = Math.round(Math.abs(a.points - b.points) * 10) / 10
  return gap ? `${a.points < b.points ? a.division : b.division} by ${pts(gap)}` : 'Even'
}

const cols = computed(() =>
  paired.value
    ? 'grid-cols-[7.5rem_minmax(0,1fr)_3.5rem_1.75rem] sm:grid-cols-[11rem_minmax(0,1fr)_4rem_2rem]'
    : 'grid-cols-[7.5rem_minmax(0,1fr)_1.75rem] sm:grid-cols-[11rem_minmax(0,1fr)_2rem]',
)
const hovered = ref<number | null>(null)
const describe = (r: (typeof rows.value)[number]) =>
  [
    ...r.segments.map((g) => `${g.division}: ${pts(g.points)} pts${g.position ? ` (${ordinal(g.position)} in ${g.division})` : ''}`),
    ...(r.penalty ? [`Penalties: ${pts(r.penalty)} pts`] : []),
  ].join('\n')
</script>

<template>
  <section>
    <div class="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <SectionHeading>Points by division</SectionHeading>
      <nav class="mb-1 inline-flex overflow-hidden rounded border border-slate-300 text-xs" aria-label="Bar alignment">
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
    <div class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
      <span v-for="d in divisions" :key="d" class="inline-flex items-center gap-1">
        <span class="size-2.5 rounded-sm" :style="{ background: divisionFills[d] }" />{{ d }} Division
      </span>
      <span class="inline-flex items-center gap-1"><span class="size-2.5 rounded-sm bg-slate-300" />Penalties</span>
    </div>
    <div class="rounded border border-slate-200 bg-surface px-2 pt-1 pb-1.5" role="list">
      <div class="grid items-end gap-2 pb-0.5 text-[11px] text-slate-500" :class="cols" aria-hidden="true">
        <span />
        <span ref="plot" class="relative h-4">
          <template v-if="paired">
            <span class="absolute pr-1.5" :style="{ right: `calc(100% - ${pct(columns[1]!.start)})` }">{{ divisions[0] }}</span>
            <span class="absolute pl-1" :style="{ left: pct(columns[1]!.start) }">{{ divisions[1] }}</span>
          </template>
          <template v-else-if="view === 'split'">
            <span v-for="(d, i) in divisions" :key="d" class="absolute" :style="{ left: pct(columns[i]!.start) }">{{ d }}</span>
          </template>
        </span>
        <span v-if="paired" class="text-right">Better</span>
        <span class="text-right">Total</span>
      </div>
      <div
        v-for="r in rows"
        :key="r.standing.entryId"
        role="listitem"
        class="relative grid items-center gap-2 rounded-sm py-px"
        :class="[cols, hovered === r.standing.entryId && 'bg-slate-50']"
        @pointerenter="hovered = r.standing.entryId"
        @pointerleave="hovered = null"
      >
        <span class="flex min-w-0 items-center gap-1 text-xs">
          <span class="w-4 shrink-0 text-right font-semibold tabular-nums">{{ r.standing.position }}</span>
          <TeamBurgee :slug="r.standing.team.slug" size="xs" />
          <Hint :text="describe(r)" cover class="min-w-0">{{ r.standing.team.schoolName }}</Hint>
          <span v-if="/\d$/.test(r.standing.entryName)" class="shrink-0 text-slate-500">{{ r.standing.entryName.match(/\d+$/)![0] }}</span>
        </span>
        <span class="relative h-4 text-[10px] leading-none font-medium tabular-nums">
          <span
            v-for="b in bars(r)"
            :key="b.key"
            class="absolute inset-y-0 flex items-center justify-center rounded-xs transition-[left,width] duration-300 motion-reduce:transition-none"
            :class="b.fill ? 'text-white' : 'bg-slate-300 text-slate-700'"
            :style="{ left: pct(b.start), width: `max(1px, calc(${pct(b.points)} - 2px))`, background: b.fill }"
            :aria-label="`${b.label}: ${pts(b.points)} points`"
            >{{ fits(b.points) ? pts(b.points) : '' }}</span
          >
        </span>
        <span v-if="paired" class="text-right text-xs whitespace-nowrap text-slate-600 tabular-nums">{{ better(r) }}</span>
        <span class="text-right text-xs font-semibold tabular-nums">{{ pts(r.total) }}</span>
      </div>
    </div>
    <p class="mt-1 text-xs text-slate-500">
      <template v-if="view === 'total'">Each team's total split by division, in finishing order. Shorter is better.</template>
      <template v-else-if="paired">
        Shorter is better. A team with a longer bar on one side was held back by that division.
        <template v-if="rows.some((r) => r.penalty)">Penalties don't count towards which division was better.</template>
      </template>
      <template v-else>Each division from its own starting line, on the same scale. Shorter is better.</template>
    </p>
  </section>
</template>
