<script setup lang="ts">
import { useSailorRegatta } from '~/services/profiles'

/** What an opened row of a sailor's regattas shows, loaded when it opens. */
const props = defineProps<{ slug: string; name: string; regatta: { season: string; slug: string } }>()
const { data, error } = useSailorRegatta(props.slug, props.regatta)
</script>

<template>
  <SailorRegattaCard v-if="data" :item="data" :sailor="name" bare />
  <p v-else class="px-2.5 py-1.5 text-[13px] text-slate-500">
    <template v-if="error">Couldn't load the races. <NuxtLink :to="`/${regatta.season}/${regatta.slug}`">Go to the regatta</NuxtLink></template>
    <template v-else>Loading the races…</template>
  </p>
</template>
