<script setup lang="ts">
import { bySeason } from '~~/shared/utils/rankings'
import { dateRange } from '~~/shared/utils/format'

/** The rankings' title, tabs, and on a ranking the menu of past ones. */
const props = defineProps<{ day?: string | null; days?: string[] }>()

const route = useRoute()
const tabs = [
  { path: '/rankings', label: 'Teams' },
  { path: '/rankings/skippers', label: 'Skippers' },
  { path: '/rankings/crews', label: 'Crews' },
  { path: '/rankings/pairs', label: 'Pairs' },
  { path: '/rankings/team-racing', label: 'Team racing' },
  { path: '/rankings/about', label: 'How it works' },
]
/** The day, conference and women's stay when you go to another ranking. */
const query = computed(() => ({ day: route.query.day, conference: route.query.conference, women: route.query.women }))
const dayText = (day: string) => dateRange(day, day, true)

/** Phones can't fit every tab, so bring the open one into view. */
const nav = ref<HTMLElement>()
onMounted(() => nav.value?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))

const picked = computed({
  get: () => props.day ?? '',
  set: (day) => navigateTo({ query: { ...route.query, day: day === props.days?.[0] ? undefined : day } }),
})
</script>

<template>
  <div class="mb-2">
    <h1 class="text-xl font-bold tracking-tight">Rankings</h1>
    <div class="mt-1 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200">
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
      <label v-if="day && days?.length" class="mb-1 flex items-center gap-1.5 text-[13px] text-slate-600">
        As of
        <select v-model="picked" class="input">
          <optgroup v-for="s in bySeason(days)" :key="s.season" :label="s.name">
            <option v-for="d in s.days" :key="d" :value="d">{{ dayText(d) }}</option>
          </optgroup>
        </select>
      </label>
    </div>
  </div>
</template>
