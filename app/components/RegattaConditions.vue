<script setup lang="ts">
import type { RegattaSummary } from '~~/shared/types/api'
import { localToday, windOnDays } from '~/services/weather'
import { regattaWindText } from '~/utils/regattaWind'

/**
 * The wind at a regatta: the forecast before and during it, what blew once it's over.
 * Loaded in the browser after the page renders, so regatta pages stay fast and cacheable.
 */
const props = defineProps<{ regatta: RegattaSummary }>()

const { data } = useAsyncData(
  `regatta-wind-${props.regatta.id}`,
  async () => {
    const v = props.regatta.venue
    if (v?.latitude == null || v.longitude == null) return null
    const today = localToday()
    const days = await windOnDays(v.latitude, v.longitude, props.regatta.startDate, props.regatta.endDate, today)
    const text = regattaWindText(days, props.regatta.startDate, props.regatta.endDate)
    return text ? { text, past: props.regatta.endDate < today } : null
  },
  { server: false, lazy: true },
)
</script>

<template>
  <p v-if="data" class="text-[13px] text-slate-600">
    {{ data.past ? 'Sailed in' : 'Forecast' }} {{ data.text }}
    <span class="text-xs">· <OpenMeteoCredit /></span>
  </p>
</template>
