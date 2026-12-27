<script setup lang="ts" generic="Race extends InstanceType<typeof RaceScore>['$props']['race']">
import type RaceScore from './RaceScore.vue'

/** A boat's points race by race, under the race numbers. */
defineProps<{ races: Race[]; names?: string }>()
</script>

<template>
  <div class="max-w-full overflow-x-auto">
    <table class="text-center tabular-nums">
      <thead class="text-[10px] text-slate-400">
        <tr>
          <th v-for="r in races" :key="r.number" scope="col" class="min-w-6 px-0.5 font-normal">{{ r.number }}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td v-for="r in races" :key="r.number" class="min-w-6 px-0.5"><RaceScore :race="r" :names="names" /></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
