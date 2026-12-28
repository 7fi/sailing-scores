<script setup lang="ts">
import type { LiveChanges } from '~/composables/useLiveChanges'

/**
 * The line above a regatta's tables: what's new since the reader last looked. While it's being sailed the line is
 * always there, so that news doesn't move the tables.
 */
const props = defineProps<{ live: boolean; changes: LiveChanges | null }>()

const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const dayAndTime = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })
/** Only the browser gets this far, so it's the reader's own time. */
const since = computed(() => {
  const at = props.changes && new Date(props.changes.since)
  return at && (at.toDateString() === new Date().toDateString() ? time : dayAndTime).format(at)
})
</script>

<template>
  <p v-if="live || changes" class="mb-1 min-h-5 text-xs leading-5 text-slate-600 sm:text-[13px]" role="status">
    <span v-if="changes" :key="`${changes.text}${changes.final}`" class="fade-new rounded-sm text-slate-900">
      <template v-if="changes.text"><template v-if="changes.final">Final. </template>New since {{ since }}: {{ changes.text }}.</template>
      <template v-else>Final since you looked at {{ since }}, with the same scores.</template>
    </span>
    <template v-else>This page updates by itself.</template>
  </p>
</template>
