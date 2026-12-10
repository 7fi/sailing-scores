<script setup lang="ts" generic="T">
import type { Column } from '~/types/table'

const props = defineProps<{
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  initialSort?: { key: string; dir: 'asc' | 'desc' }
  rowClass?: (row: T) => string
  /** The row's primary destination. Makes the whole row clickable. */
  rowLink?: (row: T) => string
  /** Shrink to the content's width instead of filling the container. */
  fit?: boolean
  /** Taller rows and slightly larger text, for short lists like the home page. */
  comfortable?: boolean
  /**
   * Header rows between groups of consecutive rows with the same `by` key (e.g. regattas by week).
   * Shown in the default order, and when sorted by one of `sorts`; other sorts would split groups.
   */
  group?: { by: (row: T) => string; label: (row: T, count: number) => string; sorts?: string[] }
}>()

defineSlots<Record<string, (props: { row: T }) => unknown>>()

// The sort lives in the URL (?sort=date&dir=desc), so a reload shows the same order. Tables on
// one page share it; a table without that column keeps its own default.
const route = useRoute()
const urlSort = computed(() => {
  const key = typeof route.query.sort === 'string' ? route.query.sort : null
  if (!key || !props.columns.some((c) => c.key === key && c.sort)) return null
  return { key, dir: route.query.dir === 'desc' ? ('desc' as const) : ('asc' as const) }
})
const sortKey = computed(() => urlSort.value?.key ?? props.initialSort?.key ?? null)
const sortDir = computed(() => urlSort.value?.dir ?? props.initialSort?.dir ?? 'asc')

const sorted = computed(() => {
  const col = props.columns.find((c) => c.key === sortKey.value)
  const by = col?.sort
  if (!by) return props.rows
  const dir = sortDir.value === 'asc' ? 1 : -1
  return [...props.rows].sort((a, b) => {
    const x = by(a)
    const y = by(b)
    if (x == null && y == null) return 0
    if (x == null) return 1
    if (y == null) return -1
    return (x < y ? -1 : x > y ? 1 : 0) * dir
  })
})

/** Consecutive runs of rows, each with a header label when grouping applies. */
const sections = computed(() => {
  const g = props.group
  if (!g || (sortKey.value && !g.sorts?.includes(sortKey.value))) return [{ key: 'all', label: null, rows: sorted.value }]
  const out: { key: string; label: string | null; rows: T[] }[] = []
  for (const row of sorted.value) {
    const key = g.by(row)
    const last = out.at(-1)
    if (last?.key === key) last.rows.push(row)
    else out.push({ key, label: null, rows: [row] })
  }
  for (const s of out) s.label = g.label(s.rows[0]!, s.rows.length)
  return out
})

function toggle(col: Column<T>) {
  const dir = sortKey.value === col.key && sortDir.value === 'asc' ? 'desc' : 'asc'
  navigateTo({ query: { ...route.query, sort: col.key, dir: dir === 'desc' ? 'desc' : undefined } }, { replace: true })
}

/** The header text: the short label on narrow screens when there is one. */
const ColumnLabel = (p: { col: Column<T> }) =>
  p.col.shortLabel
    ? [h('span', { class: 'sm:hidden' }, p.col.shortLabel), h('span', { class: 'hidden sm:inline' }, p.col.label)]
    : p.col.label

const alignClass = (col: Column<T>) =>
  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
</script>

<template>
  <div class="max-w-full overflow-x-auto rounded border border-slate-200 bg-white" :class="{ 'inline-block': fit }">
    <table class="leading-5" :class="[fit ? 'w-auto' : 'min-w-full', comfortable ? 'text-sm' : 'text-[13px]']">
      <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th
            v-for="col in columns"
            :key="col.key"
            scope="col"
            class="px-1.5 py-1 whitespace-nowrap sm:px-2"
            :class="[alignClass(col), col.class]"
            :aria-sort="sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined"
          >
            <button
              v-if="col.sort"
              type="button"
              class="inline-flex items-center gap-1 uppercase hover:text-slate-900"
              @click="toggle(col)"
            >
              <ColumnLabel :col="col" />
              <span class="w-2 text-[10px]" aria-hidden="true">{{
                sortKey === col.key ? (sortDir === 'asc' ? '▲' : '▼') : ''
              }}</span>
            </button>
            <ColumnLabel v-else :col="col" />
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <template v-for="section in sections" :key="section.key">
          <tr v-if="section.label">
            <th
              :colspan="columns.length"
              scope="colgroup"
              class="bg-slate-100/80 px-2 py-0.5 text-left text-[11px] font-semibold tracking-wide text-slate-500"
            >
              {{ section.label }}
            </th>
          </tr>
          <tr v-for="row in section.rows" :key="rowKey(row)" :class="[rowLink ? 'row' : '', rowClass?.(row)]">
            <td
              v-for="(col, i) in columns"
              :key="col.key"
              :class="[comfortable ? 'px-2 py-2 sm:px-2.5' : 'px-1.5 py-1 sm:px-2', alignClass(col), col.class]"
            >
              <RowLink v-if="rowLink && i === 0" :to="rowLink(row)" />
              <slot :name="`cell-${col.key}`" :row="row">{{ (row as Record<string, unknown>)[col.key] }}</slot>
            </td>
          </tr>
        </template>
        <tr v-if="!rows.length">
          <td :colspan="columns.length" class="px-2 py-4 text-center text-slate-500">
            <slot name="empty" :row="undefined as T">Nothing here yet.</slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
