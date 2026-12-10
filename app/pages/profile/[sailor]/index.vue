<script setup lang="ts">
import { dateRange, pts, raceRanges } from '~~/shared/utils/format'

const route = useRoute()
const { data, error, refresh } = await useFetch(() => `/api/sailors/${route.params.sailor}`)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Sailor not found', fatal: true })
useSeoMeta({ title: () => data.value?.sailor.name ?? 'Sailor' })

const stats = computed(() => {
  const results = data.value?.results ?? []
  const regattas = new Set(results.map((r) => `${r.regatta.season}/${r.regatta.slug}`))
  const races = results.reduce((n, r) => n + r.races.length, 0)
  const wins = results.reduce((n, r) => n + r.races.filter((x) => x.points === 1).length, 0)
  return { regattas: regattas.size, races, wins }
})

// Linking this profile to the signed-in account (approved by a manager of the sailor's team).
const me = useMe()
const claim = computed(() => {
  const slug = data.value?.sailor.slug
  if (me.value.sailor?.slug === slug) return 'mine'
  if (me.value.claim?.sailor.slug === slug) return 'pending'
  if (data.value?.sailor.claimed) return 'taken'
  if (!me.value.user) return 'signed-out'
  return me.value.sailor || me.value.claim ? 'unavailable' : 'available'
})
const claimAction = useAction()
async function claimProfile() {
  if (!confirm(`Link ${data.value!.sailor.name} to your account? A manager of the team approves it.`)) return
  const body = { sailor: data.value!.sailor.slug }
  if (await claimAction.run(() => $fetch('/api/me/claim', { method: 'POST', body }))) await Promise.all([refreshMe(), refresh()])
}
</script>

<template>
  <div v-if="data">
    <header class="mb-2 flex items-center gap-3">
      <TeamBurgee v-if="data.sailor.team" :slug="data.sailor.team.slug" size="md" />
      <div>
        <h1 class="text-xl font-bold tracking-tight">{{ data.sailor.name }}</h1>
        <p class="text-[13px] text-slate-600">
          <NuxtLink v-if="data.sailor.team" :to="`/teams/${data.sailor.team.slug}`">{{ data.sailor.team.schoolName }}</NuxtLink>
          <template v-if="data.sailor.gradYear"> · Class of {{ data.sailor.gradYear }}</template>
          · {{ stats.regattas }} regattas · {{ stats.races }} races · {{ stats.wins }} race wins
          <template v-if="claim === 'mine'"> · Your profile</template>
          <template v-else-if="claim === 'pending'"> · Your claim is waiting for review</template>
          <template v-else-if="claim === 'available'">
            ·
            <button type="button" class="btn-link" :disabled="claimAction.pending.value" @click="claimProfile">This is me</button>
          </template>
          <template v-else-if="claim === 'signed-out'">
            · <NuxtLink :to="{ path: '/sign-in', query: { next: route.fullPath } }">This is me</NuxtLink>
          </template>
        </p>
        <FormErrors :errors="claimAction.errors.value" />
      </div>
    </header>

    <div class="max-w-full overflow-x-auto rounded border border-slate-200 bg-white">
      <table class="min-w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Regatta</th>
            <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Date</th>
            <th scope="col" class="px-2 py-1 text-left">Team</th>
            <th scope="col" class="px-2 py-1 text-left">Boat</th>
            <th scope="col" class="hidden px-2 py-1 text-left md:table-cell">Races</th>
            <th scope="col" class="px-2 py-1 text-right">Division</th>
            <th scope="col" class="px-2 py-1 text-right">Overall</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr
            v-for="r in data.results"
            :key="`${r.regatta.season}/${r.regatta.slug}/${r.division}/${r.role}`"
            class="row"
          >
            <td class="px-2 py-1">
              <RowLink :to="`/${r.regatta.season}/${r.regatta.slug}`" />
              <NuxtLink :to="`/${r.regatta.season}/${r.regatta.slug}`" class="font-medium">{{ r.regatta.name }}</NuxtLink>
            </td>
            <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 sm:table-cell">
              {{ dateRange(r.regatta.startDate, r.regatta.startDate, true) }}
            </td>
            <td class="px-2 py-1 whitespace-nowrap"><TeamLink :team="r.team" :suffix="r.entryName" /></td>
            <td class="px-2 py-1 whitespace-nowrap">
              <span class="inline-flex items-center gap-1"><DivisionTag :division="r.division" /><span class="capitalize">{{ r.role }}</span></span>
            </td>
            <td class="hidden px-2 py-1 text-slate-600 tabular-nums md:table-cell">
              <span :title="r.races.map((x) => `R${x.number}: ${pts(x.points)}`).join('\n')">{{
                raceRanges(r.races.map((x) => x.number))
              }}</span>
            </td>
            <td class="px-2 py-1 text-right"><Placement :position="r.divisionPosition" :of="r.regatta.entryCount" /></td>
            <td class="px-2 py-1 text-right"><Placement :position="r.overallPosition" :of="r.regatta.entryCount" /></td>
          </tr>
          <tr v-if="!data.results.length">
            <td colspan="7" class="px-2 py-4 text-center text-slate-500">No regattas sailed yet.</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
