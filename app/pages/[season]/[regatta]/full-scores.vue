<script setup lang="ts">
import { regattaPreview } from '~~/shared/utils/linkPreview'
import { useFullScores } from '~/services/regattas'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error, refresh } = await useFullScores(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
const live = computed(() => data.value?.regatta.status === 'in_progress')
const { boats, refresh: refreshBoats } = useFollowedBoats(regatta, live)
useLiveRefresh(() => Promise.all([refresh(), refreshBoats()]), live)
const changes = useLiveChanges(() => data.value)
useSeoMeta({ title: () => (data.value ? `Full scores: ${data.value.regatta.name}` : 'Full scores') })
useLinkPreview(() => data.value && regattaPreview(data.value.regatta, 'Full scores', data.value.standings))
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" :updated="data.scored.changedAt" />
    <LiveNote :live="live" :changes="changes" />
    <TeamRaceScores v-if="data.teamRacing" :standings="data.standings" :racing="data.teamRacing" :rp="data.rp" :live="live" :changes="changes" :followed="boats" />
    <FullScoresTable
      v-else
      :regatta="data.regatta"
      :standings="data.standings"
      :races="data.races"
      :finishes="data.finishes"
      :penalties="data.penalties"
      :rp="data.rp"
      :live="live"
      :changes="changes"
      :followed="boats"
    />
  </div>
</template>
