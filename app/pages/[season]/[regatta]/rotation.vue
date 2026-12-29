<script setup lang="ts">
import type { Division } from '~~/shared/scoring/types'
import { regattaPreview } from '~~/shared/utils/linkPreview'
import { useMyBoats, useRegattaRotation } from '~/services/regattas'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const me = useMe()
const [{ data, error, refresh }, { data: boats, refresh: refreshBoats }] = await Promise.all([
  useRegattaRotation(regatta),
  useMyBoats(regatta, !!me.value.sailor),
])
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `Rotation: ${data.value.regatta.name}` : 'Rotation') })
useLinkPreview(() => data.value && regattaPreview(data.value.regatta, 'Rotation'))

const final = computed(() => data.value?.regatta.status === 'final')
/** Hosts post rotations, and change them, up to and during racing. */
useLiveRefresh(() => Promise.all([refresh(), ...(me.value.sailor ? [refreshBoats()] : [])]), () => !final.value)

const rotation = computed(() => data.value?.rotation ?? null)
/** Without one set or posted there's nothing to show: the default would send people to the wrong boats. */
const posted = computed(() =>
  data.value?.teamRacing ? data.value.teamRacing.races.some((r) => r.boats || !data.value!.teamRacing!.fromTechscore) : !!data.value?.entries.length && !!rotation.value && rotation.value.source !== 'default',
)
const lastRace = computed(() => Math.max(0, ...Object.values(data.value?.lastRaces ?? {})))
const races = computed(() => (rotation.value ? racesToShow(lastRace.value, final.value, rotation.value) : 0))
/** The next race in each division, which may be a race apart. */
const next = computed(() => {
  const out: Partial<Record<Division, number>> = {}
  if (!final.value) for (const d of rotation.value?.divisions ?? []) out[d.division] = (data.value!.lastRaces[d.division] ?? 0) + 1
  return out
})
const summary = computed(() => {
  const r = rotation.value
  if (!r) return ''
  return r.posted ? `${r.posted.description ?? ''} As posted on techscore.`.trim() : rotationSummary(r, data.value!.entries.length)
})
const mine = (entryId: number, division: Division) =>
  boats.value.some((b) => b.entryId === entryId && (b.division ?? division) === division)
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <p v-if="!posted" class="text-[13px] text-slate-600">{{ final ? 'No rotation was posted for this regatta.' : 'No rotation has been posted yet.' }}</p>
    <TeamRaceRotation v-else-if="data.teamRacing" :entries="data.entries" :rounds="data.teamRacing.rounds" :races="data.teamRacing.races" :mine="boats" :final="final" :from-techscore="data.teamRacing.fromTechscore" />
    <template v-else-if="rotation">
      <NextBoat v-if="!final && boats.length" :boats="boats" :entries="data.entries" :rotation="rotation" :next="next" />
      <p class="mb-2 text-[13px] text-slate-600">
        {{ summary }}
        <template v-if="rotation.twoFleets && !rotation.twoFleets.every && !rotation.twoFleets.after.length && !final">The table doesn't have the switch yet. </template>
        <template v-if="!final && lastRace">Highlighted: the next race{{ rotation.divisions.length > 1 ? ' in each division' : '' }}.</template>
      </p>
      <RotationTable
        :entries="data.entries"
        :rotation="rotation"
        :races="races"
        :next="next"
        :mine="mine"
      />
    </template>
  </div>
</template>
