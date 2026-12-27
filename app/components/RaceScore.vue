<script setup lang="ts">
import type { SailorBoat } from '~~/shared/types/api'
import { pts } from '~~/shared/utils/format'

/** A boat's points in one race: bold for a win, and red with its code for a penalty. */
type Race = SailorBoat['races'][number]
const props = defineProps<{
  race: Pick<Race, 'number' | 'points' | 'code'> & Partial<Pick<Race, 'counted' | 'aboard'>>
  /** Who this is about, to say that they sat it out when `aboard` is false. */
  names?: string
}>()
const satOut = computed(() => props.race.aboard === false)
const notCounted = computed(() => props.race.counted === false)
const title = computed(() => {
  const { number, points, code } = props.race
  return `Race ${number}: ${code ? `${code}, ` : ''}${pts(points)} pts${satOut.value ? ` (${props.names} sat out)` : ''}${notCounted.value ? ', not counted yet' : ''}`
})
</script>

<template>
  <span :class="[satOut ? 'text-faint' : race.code ? 'text-red-700' : race.points === 1 ? 'font-semibold' : '', notCounted && 'italic']" :title="title"
    >{{ pts(race.points) }}<sup v-if="race.code" class="ml-px text-[8px]">{{ race.code }}</sup></span
  >
</template>
