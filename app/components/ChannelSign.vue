<script setup lang="ts">
import type { HubChannel } from '~~/shared/types/hub'

/** What kind of chat it is, in a circle: an event's, a private channel, or one for the whole team. */
const props = defineProps<{ channel: HubChannel }>()
const kind = computed(() => (props.channel.event ? 'Event' : props.channel.everyone ? 'Channel' : 'Private channel'))
</script>

<template>
  <span class="inline-flex shrink-0 items-center justify-center rounded-full bg-navy-100 text-navy-700" :title="kind">
    <svg viewBox="0 0 20 20" class="size-1/2" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="kind">
      <path v-if="channel.event" d="M6 2.5v2.5m8-2.5v2.5M3 8h14M4.5 4h11A1.5 1.5 0 0 1 17 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 15.5v-10A1.5 1.5 0 0 1 4.5 4Z" />
      <path v-else-if="channel.everyone" d="M7.5 3 6 17M14 3l-1.5 14M3.5 7.5h14M2.5 12.5h14" />
      <path v-else d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9M5 9h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z" />
    </svg>
  </span>
</template>
