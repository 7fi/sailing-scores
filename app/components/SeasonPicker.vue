<script setup lang="ts">
import { academicYear, seasonName, seasonOrder } from '~~/shared/utils/format'

/**
 * Season switcher: ‹ › step through seasons, and the middle button opens a compact
 * grid of every season by academic year. Seasons not in `seasons` are shown greyed out.
 */
const props = defineProps<{
  seasons: { slug: string; name: string }[]
  current: string
  /** Build the link for a season; defaults to /[season]. */
  to?: (slug: string) => string
}>()

const link = (slug: string) => (props.to ? props.to(slug) : `/${slug}`)
const sorted = computed(() => [...props.seasons].sort((a, b) => seasonOrder(a.slug) - seasonOrder(b.slug)))
const index = computed(() => sorted.value.findIndex((s) => s.slug === props.current))
const prev = computed(() => (index.value > 0 ? sorted.value[index.value - 1] : undefined))
const next = computed(() => (index.value >= 0 && index.value < sorted.value.length - 1 ? sorted.value[index.value + 1] : undefined))

const available = computed(() => new Set(props.seasons.map((s) => s.slug)))
/** Academic years, newest first, each with its fall and spring season. */
const years = computed(() => {
  const all = [...props.seasons.map((s) => academicYear(s.slug)), academicYear(props.current)]
  const [lo, hi] = [Math.min(...all), Math.max(...all)]
  return Array.from({ length: hi - lo + 1 }, (_, i) => {
    const y = hi - i
    const yy = (n: number) => String(n % 100).padStart(2, '0')
    return { label: `${y}–${yy(y + 1)}`, terms: [{ slug: `f${yy(y)}`, label: 'Fall' }, { slug: `s${yy(y + 1)}`, label: 'Spring' }] }
  })
})

const menu = ref<HTMLDetailsElement>()
const route = useRoute()
watch(() => route.fullPath, () => menu.value?.removeAttribute('open'))
const closeOutside = (e: MouseEvent) => {
  if (menu.value?.open && !menu.value.contains(e.target as Node)) menu.value.removeAttribute('open')
}
onMounted(() => document.addEventListener('click', closeOutside))
onBeforeUnmount(() => document.removeEventListener('click', closeOutside))

const arrow = 'inline-flex size-6 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:no-underline'
</script>

<template>
  <div class="inline-flex items-center gap-1 text-[13px]">
    <NuxtLink v-if="prev" :to="link(prev.slug)" :class="arrow" :title="prev.name" :aria-label="`Previous season: ${prev.name}`">‹</NuxtLink>
    <span v-else :class="[arrow, 'pointer-events-none opacity-40']" aria-hidden="true">‹</span>

    <details ref="menu" class="relative">
      <summary
        class="flex h-6 cursor-pointer list-none items-center gap-1 rounded border border-slate-300 bg-white px-2 text-slate-900 select-none hover:bg-slate-50 [&::-webkit-details-marker]:hidden"
      >
        {{ seasonName(current) }}
        <svg viewBox="0 0 20 20" class="size-3.5 text-slate-400" fill="currentColor" aria-hidden="true">
          <path d="M5.2 7.2a.75.75 0 0 1 1.06 0L10 10.94l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L5.2 8.26a.75.75 0 0 1 0-1.06Z" />
        </svg>
      </summary>
      <div class="absolute right-0 z-30 mt-1 max-h-80 w-52 overflow-y-auto rounded border border-slate-200 bg-white py-1 shadow-lg">
        <table class="w-full text-[13px]">
          <tbody>
            <tr v-for="y in years" :key="y.label">
              <th scope="row" class="px-2 py-0.5 text-left font-normal whitespace-nowrap text-slate-500 tabular-nums">{{ y.label }}</th>
              <td v-for="t in y.terms" :key="t.slug" class="px-0.5 py-0.5">
                <NuxtLink
                  v-if="available.has(t.slug)"
                  :to="link(t.slug)"
                  class="block rounded px-1.5 text-center hover:bg-navy-50 hover:no-underline"
                  :class="t.slug === current ? 'bg-navy-700 !text-white' : ''"
                  :aria-current="t.slug === current ? 'page' : undefined"
                  >{{ t.label }}</NuxtLink
                >
                <span v-else class="block px-1.5 text-center text-slate-300">{{ t.label }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>

    <NuxtLink v-if="next" :to="link(next.slug)" :class="arrow" :title="next.name" :aria-label="`Next season: ${next.name}`">›</NuxtLink>
    <span v-else :class="[arrow, 'pointer-events-none opacity-40']" aria-hidden="true">›</span>
  </div>
</template>
