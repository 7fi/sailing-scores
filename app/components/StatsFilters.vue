<script setup lang="ts">
import type { SailorStats } from '~~/shared/types/api'
import { STAT_DIMENSIONS, type StatDimension } from '~~/shared/utils/sailorStats'

/** What part of a sailor's races the stats are about: a menu for everything they've done more than one of, kept in the URL. */
const props = defineProps<{ stats: SailorStats }>()
const route = useRoute()
const advanced = useAdvancedMode()

const menus = computed(() =>
  STAT_DIMENSIONS.flatMap((dimension) => {
    const groups = props.stats.by[dimension] ?? []
    const value = props.stats.filters[dimension] ?? ''
    if (!value && (groups.length < 2 || (dimension === 'wind' && !advanced.value))) return []
    const options = (dimension === 'season' ? groups.toReversed() : groups).map((g) => ({ value: g.key, label: `${statGroupName(dimension, g).name} (${g.races})` }))
    // Picked, but with no races left once the other menus have had their say.
    if (value && !groups.some((g) => g.key === value)) options.push({ value, label: `${statGroupName(dimension, { key: value, name: null }).name} (0)` })
    return [{ dimension, value, options }]
  }),
)
const cleared = computed(() => Object.fromEntries(STAT_DIMENSIONS.map((d) => [d, undefined])))
const pick = (dimension: StatDimension, e: Event) =>
  navigateTo({ query: { ...route.query, [dimension]: (e.target as HTMLSelectElement).value || undefined } }, { replace: true })
</script>

<template>
  <div v-if="menus.length" class="flex flex-wrap items-center gap-1.5">
    <select
      v-for="m in menus"
      :key="m.dimension"
      class="input max-w-44"
      :class="{ '!border-navy-500 font-medium': m.value }"
      :aria-label="statHeadings[m.dimension]"
      :value="m.value"
      @change="pick(m.dimension, $event)"
    >
      <option value="">{{ statAnything[m.dimension] }}</option>
      <option v-for="o in m.options" :key="o.value" :value="o.value" :selected="o.value === m.value">{{ o.label }}</option>
    </select>
    <NuxtLink v-if="Object.keys(stats.filters).length" :to="{ query: { ...route.query, ...cleared } }" replace class="px-1 text-[13px]">Clear</NuxtLink>
  </div>
</template>
