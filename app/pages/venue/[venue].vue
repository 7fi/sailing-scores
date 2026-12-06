<script setup lang="ts">
const route = useRoute()
const { data, error } = await useFetch(() => `/api/venues/${route.params.venue}`)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Venue not found', fatal: true })
useSeoMeta({ title: () => data.value?.venue.name ?? 'Venue' })
</script>

<template>
  <div v-if="data">
    <h1 class="text-xl font-bold tracking-tight">{{ data.venue.name }}</h1>
    <p class="mb-2 text-[13px] text-slate-600">
      {{ [data.venue.address, data.venue.city, data.venue.state].filter(Boolean).join(', ') }}
      · {{ data.regattas.length }} regattas
    </p>
    <RegattaTable :regattas="data.regattas" show-year show-status group-by-week />
  </div>
</template>
