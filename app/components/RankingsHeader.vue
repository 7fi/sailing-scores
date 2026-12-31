<script setup lang="ts">
/** The rankings' title, tabs, and on a ranking the timeline of past ones. */
defineProps<{ day?: string | null; days?: string[] }>()

const route = useRoute()
const tabs = [
  { path: '/rankings', label: 'Teams' },
  { path: '/rankings/skippers', label: 'Skippers' },
  { path: '/rankings/crews', label: 'Crews' },
  { path: '/rankings/pairs', label: 'Pairs' },
  { path: '/rankings/singlehanded', label: 'Singlehanded' },
  { path: '/rankings/about', label: 'How it works' },
]
/** The day and the choices above the table or graph stay when you go to another ranking. */
const query = computed(() => {
  const { day, racing, women, conference, view, years } = route.query
  return { day, racing, women, conference, view, years }
})

/** Phones can't fit every tab, so bring the open one into view. */
const nav = ref<HTMLElement>()
onMounted(() => nav.value?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
</script>

<template>
  <div class="mb-2">
    <h1 class="text-xl font-bold tracking-tight">Rankings</h1>
    <div class="mt-1 border-b border-slate-200">
      <nav ref="nav" class="-mb-px flex max-w-full gap-0.5 overflow-x-auto whitespace-nowrap" aria-label="Rankings">
        <NuxtLink
          v-for="t in tabs"
          :key="t.path"
          :to="{ path: t.path, query }"
          class="border-b-2 border-transparent px-2.5 py-1 text-[13px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:no-underline"
          exact-active-class="!border-navy-700 !text-navy-900"
          >{{ t.label }}</NuxtLink
        >
      </nav>
    </div>
    <RankingTimeline v-if="day && days" :day="day" :days="days" class="mt-2" />
  </div>
</template>
