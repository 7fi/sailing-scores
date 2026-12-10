<script setup lang="ts">
import { useRegattaRotation } from '~/services/regattas'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error } = await useRegattaRotation(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `Rotation: ${data.value.regatta.name}` : 'Rotation') })

const final = computed(() => data.value?.regatta.status === 'final')
const races = computed(() =>
  data.value ? racesToShow(data.value.lastRace, final.value, data.value.rotation.racesPerSet) : 0,
)
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <p v-if="!data.entries.length" class="text-[13px] text-slate-600">No teams yet.</p>
    <template v-else>
      <p class="mb-2 text-[13px] text-slate-600">
        {{ rotationSummary(data.rotation, data.entries.length) }}
        <template v-if="!final && data.lastRace">Highlighted: the next race, {{ data.lastRace + 1 }}.</template>
      </p>
      <RotationTable
        :entries="data.entries"
        :rotation="data.rotation"
        :races="races"
        :next="final ? null : data.lastRace + 1"
      />
    </template>
  </div>
</template>
