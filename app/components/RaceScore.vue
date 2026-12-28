<script setup lang="ts">
import type { SailorBoat } from '~~/shared/types/api'
import { codeText } from '~~/shared/scoring/codes'
import { pts } from '~~/shared/utils/format'

/** A boat's points in one race: bold for a win, and red with its code for a penalty. Only one with more to it than that opens. */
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
  const line = `Race ${number}: ${pts(points)} pts${satOut.value ? ` (${props.names} sat out)` : ''}${notCounted.value ? ', not counted yet' : ''}`
  return code ? `${line}\n${codeText(code)}` : line
})
const look = computed(() => [satOut.value ? 'text-faint' : props.race.code ? 'text-red-700' : props.race.points === 1 ? 'font-semibold' : '', notCounted.value && 'italic'])
</script>

<template>
  <Hint v-if="race.code || satOut || notCounted" :text="title" mark :class="look"
    >{{ pts(race.points) }}<sup v-if="race.code" class="ml-px text-[8px]">{{ race.code }}</sup></Hint
  >
  <span v-else :class="look" :title="title">{{ pts(race.points) }}</span>
</template>
