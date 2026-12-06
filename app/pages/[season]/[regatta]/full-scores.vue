<script setup lang="ts">
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const { data, error, refresh } = await useFetch(
  () => `/api/regattas/${route.params.season}/${route.params.regatta}/full-scores`,
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useLiveRefresh(refresh, () => data.value?.regatta.status === 'in_progress')
useSeoMeta({ title: () => (data.value ? `Full scores: ${data.value.regatta.name}` : 'Full scores') })
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <FullScoresTable
      :regatta="data.regatta"
      :standings="data.standings"
      :races="data.races"
      :finishes="data.finishes"
      :penalties="data.penalties"
    />
  </div>
</template>
