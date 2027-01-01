<script setup lang="ts">
import { regattaPreview } from '~~/shared/utils/linkPreview'
import { useRegatta } from '~/services/regattas'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error, refresh } = await useRegatta(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
const live = computed(() => data.value?.regatta.status === 'in_progress')
const { boats, refresh: refreshBoats } = useFollowedBoats(regatta, live)
useLiveRefresh(() => Promise.all([refresh(), refreshBoats()]), live)
const changes = useLiveChanges(() => data.value)
useSeoMeta({ title: () => data.value?.regatta.name ?? 'Regatta' })
useLinkPreview(() => data.value && regattaPreview(data.value.regatta, undefined, data.value.standings))
/** Before anyone is entered, an empty table says nothing the schedule doesn't. Nor does one without scores, next to where they're expected to finish. */
const entered = computed(() => !data.value?.expected && (!!data.value?.standings.length || !data.value?.schedule))
/** The charts need a couple of races before there's a story to tell. */
const charts = computed(() => (data.value && !data.value.teamRacing ? data.value.progression.steps.length > 1 : false))
const advanced = useAdvancedMode()
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" :updated="data.scored.changedAt" />
    <RegattaStrengthLine v-if="data.strength" :regatta="data.regatta" :strength="data.strength" />
    <RegattaSchedule v-if="data.schedule" :regatta="data.regatta" :schedule="data.schedule" />
    <ExpectedFinish v-if="data.expected" :regatta="data.regatta" :expected="data.expected" />
    <LiveNote :live="live" :changes="changes" />
    <template v-if="!entered" />
    <TeamRaceStandings v-else-if="data.teamRacing" :standings="data.standings" :racing="data.teamRacing" :live="live" :changes="changes" :followed="boats" />
    <div v-else class="grid items-start gap-x-6 gap-y-4 xl:grid-cols-[auto_minmax(0,1fr)]">
      <StandingsTable :regatta="data.regatta" :standings="data.standings" :live="live" :changes="changes" :followed="boats" />
      <RaceProgressChart
        v-if="charts"
        :regatta="data.regatta"
        :standings="data.standings"
        :progression="data.progression"
        class="min-w-0 xl:max-w-5xl"
      />
    </div>
    <div v-if="charts && !data.teamRacing && (advanced || data.regatta.divisionCount > 1)" class="mt-5 grid items-start gap-x-6 gap-y-5 lg:grid-cols-2">
      <PointsByDivisionChart v-if="data.regatta.divisionCount > 1" :regatta="data.regatta" :standings="data.standings" class="min-w-0" />
      <ConsistencyChart v-if="advanced" :regatta="data.regatta" :standings="data.standings" :progression="data.progression" class="min-w-0" />
    </div>
  </div>
</template>
