<script setup lang="ts">
import { regattaPreview } from '~~/shared/utils/linkPreview'
import { useRegattaSailors } from '~/services/regattas'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error } = await useRegattaSailors(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `Sailors: ${data.value.regatta.name}` : 'Sailors') })
useLinkPreview(() => data.value && regattaPreview(data.value.regatta, 'Sailors'))
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <TeamRaceSailors v-if="data.teamRacing" :standings="data.standings" :racing="data.teamRacing" :rp="data.rp" />
    <RpTable v-else :regatta="data.regatta" :standings="data.standings" :rp="data.rp" />
  </div>
</template>
