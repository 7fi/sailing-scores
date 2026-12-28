<script setup lang="ts">
import type { Lineup } from '~~/shared/types/api'

/** People in a boat, linked, with their roles: "Anna Lee '27 (skipper) and Ben Cho '28 (crew)". The `own` ones are bold. */
withDefaults(defineProps<{ sailors: Lineup['sailors']; roles?: boolean }>(), { roles: true })

const year = (y: number | null) => (y ? ` '${String(y).slice(2)}` : '')
const separator = (i: number, n: number) => (i === 0 ? '' : i === n - 1 ? ' and ' : ', ')
</script>

<template>
  <span v-for="(s, i) in sailors" :key="s.slug"
    >{{ separator(i, sailors.length) }}<NuxtLink :to="`/profile/${s.slug}`" :class="{ 'font-semibold': s.own }">{{ s.name }}</NuxtLink
    ><span class="text-xs text-slate-400">{{ year(s.gradYear) }}</span
    ><span v-if="roles" class="text-xs text-slate-500">{{ ` (${s.role})` }}</span></span
  >
</template>
