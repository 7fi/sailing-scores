<script setup lang="ts">
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const { data, error } = await useFetch(() => `/api/regattas/${route.params.season}/${route.params.regatta}/sailors`)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `Sailors: ${data.value.regatta.name}` : 'Sailors') })
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <RpTable :regatta="data.regatta" :standings="data.standings" :rp="data.rp" />
  </div>
</template>
