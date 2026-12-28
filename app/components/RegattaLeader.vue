<script setup lang="ts">
import type { RegattaSummary } from '~~/shared/types/api'

/** For lists on a phone: who won a regatta or is leading it, or who hosts it when there are no scores yet. */
const props = defineProps<{ regatta: Pick<RegattaSummary, 'status' | 'leader' | 'hosts'> }>()

const tied = computed(() => (props.regatta.leader?.tied ?? 0) > 1)
const team = computed(() => (tied.value ? null : (props.regatta.leader ?? props.regatta.hosts[0] ?? null)))
</script>

<template>
  <span v-if="tied || team" class="flex min-w-0 items-center gap-1 text-xs leading-4 text-slate-500">
    <template v-if="tied">{{ regatta.leader!.tied }} tied for first</template>
    <template v-else-if="team">
      <TeamBurgee :slug="team.slug" size="xs" :label="regatta.leader?.sailor ? team.schoolName : undefined" />
      <template v-if="regatta.leader">
        <span class="truncate">{{ regatta.leader.sailor ?? team.schoolName }}</span>
        <span>{{ regatta.status === 'final' ? 'won' : 'leads' }}</span>
      </template>
      <span v-else class="truncate">Hosted by {{ team.schoolName }}</span>
    </template>
  </span>
</template>
