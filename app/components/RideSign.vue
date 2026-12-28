<script setup lang="ts">
import type { HubEvent } from '~~/shared/types/hub'

/** A small sign that you have a seat to an event, or still need one. `compact` for the calendar, where only the car fits. */
defineProps<{ ride: HubEvent['ride']; compact?: boolean }>()
const SAYS = { driver: "You're driving", rider: 'You have a seat', none: 'No seat yet', own: '' }
</script>

<template>
  <span
    v-if="ride && ride !== 'own'"
    class="inline-flex shrink-0 items-center gap-0.5 text-xs whitespace-nowrap"
    :class="compact ? 'align-[-1px]' : ride === 'none' ? 'font-medium text-amber-700' : 'text-slate-500'"
    :title="SAYS[ride]"
  >
    <svg viewBox="0 0 16 12" class="h-2.5 w-3.5 fill-current" aria-hidden="true">
      <path
        fill-rule="evenodd"
        d="M4.4 1h7.2c.5 0 1 .3 1.2.8L14 5c.6.2 1 .8 1 1.4V9c0 .5-.4 1-1 1h-.5a1.5 1.5 0 0 1-3 0h-5a1.5 1.5 0 0 1-3 0H2c-.6 0-1-.5-1-1V6.400C1 5.800 1.400 5.200 2 5l1.200-3.200C3.400 1.300 3.900 1 4.400 1Zm.2 1.300L3.600 5h8.800l-1-2.700H4.600Z"
      />
    </svg>
    <template v-if="compact"><span aria-hidden="true">{{ ride === 'none' ? '?' : '✓' }}</span><span class="sr-only">{{ SAYS[ride] }}</span></template>
    <template v-else>{{ SAYS[ride] }}</template>
  </span>
</template>
