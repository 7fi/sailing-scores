<script setup lang="ts">
import type { Conditions } from '~/services/weather'
import { compass, weatherLabel, windText } from '~~/shared/utils/wind'

/** One line of conditions now: wind, temperature, sky, and water when there's marine data. */
const props = defineProps<{
  conditions: Conditions
  water?: { waterTemp: number | null; waveHeight: number | null } | null
}>()

const wind = computed(() => {
  const c = props.conditions
  const speed = Math.round(c.windSpeed)
  return windText({
    min: speed,
    max: speed,
    gust: c.windGusts == null ? null : Math.round(c.windGusts),
    direction: c.windDirection == null || speed === 0 ? null : compass(c.windDirection),
  })
})
const time = computed(() => {
  const [h, m] = props.conditions.time.slice(11, 16).split(':').map(Number)
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h! < 12 ? 'am' : 'pm'}`
})
</script>

<template>
  <p class="text-[13px] text-slate-600">
    <span class="text-base font-semibold text-slate-900 tabular-nums">{{ wind }}</span>
    <template v-if="conditions.temperature != null"> · {{ Math.round(conditions.temperature) }}°F</template>
    <template v-if="conditions.weatherCode != null"> · {{ weatherLabel(conditions.weatherCode) }}</template>
    <template v-if="water?.waterTemp != null"> · Water {{ Math.round(water.waterTemp) }}°F</template>
    <template v-if="water?.waveHeight != null"> · Waves {{ water.waveHeight.toFixed(1) }} ft</template>
    <span class="text-slate-400"> · at {{ time }} local</span>
  </p>
</template>
