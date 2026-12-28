<script setup lang="ts">
import type { FollowedBoat } from '~~/shared/types/api'

/** Under a live regatta's table: why some rows are highlighted. */
const props = defineProps<{ boats: FollowedBoat[]; singlehanded?: boolean }>()

const SHOWN = 4
const names = computed(() => {
  const all = [...new Map(props.boats.flatMap((b) => b.sailors).map((s) => [s.slug, s.name])).values()]
  return all.length > SHOWN ? `${all.slice(0, SHOWN).join(', ')} and ${all.length - SHOWN} more` : all.join(', ')
})
</script>

<template>
  <p v-if="boats.length" class="mt-1.5 text-xs text-slate-500">
    Highlighted: {{ singlehanded ? 'sailors you follow' : `${boats.length === 1 ? 'the team' : 'teams'} with sailors you follow (${names})` }}.
  </p>
</template>
