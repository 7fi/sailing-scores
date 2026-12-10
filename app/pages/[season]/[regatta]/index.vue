<script setup lang="ts">
import { useRegatta } from '~/services/regattas'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error, refresh } = await useRegatta(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useLiveRefresh(refresh, () => data.value?.regatta.status === 'in_progress')
useSeoMeta({ title: () => data.value?.regatta.name ?? 'Regatta' })
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <StandingsTable :regatta="data.regatta" :standings="data.standings" />
  </div>
</template>
