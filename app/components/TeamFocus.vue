<script setup lang="ts">
import type { TeamRef } from '~~/shared/types/api'

/** Picks the team to narrow a list of races to (see useTeamFocus). */
const props = defineProps<{ standings: { entryId: number; entryName: string; team: TeamRef }[] }>()
const model = defineModel<number | ''>({ required: true })

const teams = computed(() =>
  [...props.standings].sort((a, b) => a.team.schoolName.localeCompare(b.team.schoolName) || a.entryName.localeCompare(b.entryName, 'en', { numeric: true })),
)
</script>

<template>
  <label class="flex items-center gap-1.5 text-[13px] text-slate-700">
    <span class="sr-only">Team</span>
    <select v-model="model" class="input">
      <option value="">All teams</option>
      <option v-for="t in teams" :key="t.entryId" :value="t.entryId">{{ t.team.schoolName }} {{ t.entryName }}</option>
    </select>
  </label>
</template>
