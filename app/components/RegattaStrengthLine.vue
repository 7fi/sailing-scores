<script setup lang="ts">
import type { RegattaStrength, RegattaSummary } from '~~/shared/types/api'
import { ordinal, seasonName } from '~~/shared/utils/format'
import { STRENGTH_TOP } from '~~/shared/utils/rankings'

/** How strong a regatta was for its season, in one line. The season's list, sorted by it, is a click away. */
defineProps<{ regatta: RegattaSummary; strength: RegattaStrength }>()
</script>

<template>
  <p class="mb-2 flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-slate-600 tabular-nums">
    <span>
      <Hint text="The average rating of the skippers who raced, by races sailed. The average ranked skipper is 1500.">Strength</Hint>
      <span class="ml-1 font-semibold text-slate-900">{{ strength.rating }}</span>
    </span>
    <span aria-hidden="true">·</span>
    <NuxtLink :to="`/${regatta.season}?sort=strength`">{{ strength.position === 1 ? 'strongest' : `${ordinal(strength.position)} strongest` }} of {{ strength.of }} in {{ seasonName(regatta.season) }}</NuxtLink>
    <template v-if="strength.top">
      <span aria-hidden="true">·</span>
      <span>{{ strength.top }} of the top {{ STRENGTH_TOP }} {{ regatta.singlehanded ? 'singlehanded sailors' : 'skippers' }}</span>
    </template>
  </p>
</template>
