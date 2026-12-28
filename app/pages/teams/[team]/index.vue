<script setup lang="ts">
import { championshipPath } from '~~/shared/championships/names'
import { howText } from '~~/shared/championships/text'
import { DIVISIONS } from '~~/shared/scoring/types'
import { dateRange, ordinal, pts } from '~~/shared/utils/format'
import { teamPreview } from '~~/shared/utils/linkPreview'
import { recordText } from '~~/shared/utils/teamRacing'
import { weekOf } from '~~/shared/utils/weekend'
import { useTeam } from '~/services/teams'

const route = useRoute()
const season = () => (typeof route.query.season === 'string' ? route.query.season : undefined)
const { data, error } = await useTeam(() => String(route.params.team), season)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Team not found', fatal: true })
useSeoMeta({ title: () => data.value?.team.schoolName ?? 'Team' })

const best = computed(() => {
  const positions = (data.value?.regattas ?? []).flatMap((r) => r.entries.map((e) => e.position)).filter((p) => p != null)
  return positions.length ? Math.min(...positions) : null
})
useLinkPreview(() => data.value && teamPreview(data.value.team, { season: data.value.season.name, ranks: data.value.ranks, regattas: data.value.regattas.length, best: best.value }))
/** Regattas in consecutive Monday–Sunday weeks (the API returns them newest first). */
const weeks = computed(() => {
  const out: { start: string; label: string; regattas: NonNullable<typeof data.value>['regattas'] }[] = []
  for (const r of data.value?.regattas ?? []) {
    const w = weekOf(r.regatta.startDate)
    const last = out.at(-1)
    if (last?.start === w.start) last.regattas.push(r)
    else out.push({ start: w.start, label: dateRange(w.start, w.end), regattas: [r] })
  }
  return out
})
/** "Open Team Race (won the NEISA championship)"; for sailors on their own, who they are. Provisional until the field is known. */
const nationals = computed(() => {
  const { year, championships } = data.value?.nationals ?? { year: 0, championships: [] }
  return championships.map((c) => ({
    ...c,
    to: championshipPath(year, c.key),
    about: [...c.who.map((w) => w.sailor?.name ?? howText(w.how)), c.provisional && 'provisional'].filter(Boolean).join(', '),
  }))
})
const isTeamRacing = (r: { regatta: { scoring: string } }) => r.regatta.scoring === 'team'
const maxDivisions = computed(() => Math.max(1, ...(data.value?.regattas ?? []).filter((r) => !isTeamRacing(r)).map((r) => r.regatta.divisionCount)))
/** Team racing has a record instead of points. */
const scoreLabel = computed(() => (data.value?.regattas.some(isTeamRacing) ? 'Score' : 'Points'))
</script>

<template>
  <div v-if="data">
    <TeamHeader :team="data.team" :season="data.season" :seasons="data.seasons" :ranks="data.ranks" />

    <p v-if="nationals.length" class="mb-3 text-[13px] text-slate-600">
      Qualified for nationals:
      <template v-for="(c, i) in nationals" :key="c.key"
        ><template v-if="i">, </template><NuxtLink :to="c.to">{{ c.name }}</NuxtLink><template v-if="c.about"> ({{ c.about }})</template></template
      >
    </p>
    <TeamComing v-if="data.coming.length" :coming="data.coming" class="mb-4" />
    <section>
      <SectionHeading>
        {{ data.season.name }}
        <span class="font-normal normal-case">
          {{ data.regattas.length }} regattas<template v-if="best"> · best finish {{ ordinal(best) }}</template>
        </span>
      </SectionHeading>
      <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
        <table class="text-[13px] leading-5">
          <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <tr>
              <th scope="col" class="px-2 py-1 text-left">Regatta</th>
              <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Date</th>
              <th scope="col" class="hidden px-2 py-1 text-left lg:table-cell">Host</th>
              <th scope="col" class="px-2 py-1 text-left">Entry</th>
              <th scope="col" class="hidden px-2 py-1 text-right sm:table-cell">{{ scoreLabel }}</th>
              <th scope="col" class="px-2 py-1 text-right">Place</th>
              <th
                v-for="d in DIVISIONS.slice(0, maxDivisions)"
                :key="d"
                scope="col"
                class="hidden w-12 px-2 py-1 text-right md:table-cell"
              >
                {{ d }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <template v-for="week in weeks" :key="week.start">
              <tr>
                <th
                  :colspan="6 + maxDivisions"
                  scope="colgroup"
                  class="bg-slate-100/80 px-2 py-0.5 text-left text-[11px] font-semibold tracking-wide text-slate-500"
                >
                  {{ week.label }}
                </th>
              </tr>
              <template v-for="r in week.regattas" :key="r.regatta.id">
                <tr v-for="(e, i) in r.entries" :key="e.name" class="row">
                  <td v-if="i === 0" :rowspan="r.entries.length" class="px-2 py-1 align-top">
                    <NuxtLink :to="`/${r.regatta.season}/${r.regatta.slug}`" class="font-medium">{{ r.regatta.name }}</NuxtLink>
                    <StatusLabel v-if="r.regatta.status !== 'final'" :status="r.regatta.status" class="ml-1.5 text-xs" />
                  </td>
                  <td
                    v-if="i === 0"
                    :rowspan="r.entries.length"
                    class="hidden px-2 py-1 align-top whitespace-nowrap text-slate-600 sm:table-cell"
                  >
                    {{ dateRange(r.regatta.startDate, r.regatta.endDate) }}
                  </td>
                  <td v-if="i === 0" :rowspan="r.entries.length" class="hidden px-2 py-1 align-top lg:table-cell">
                    <span class="flex max-w-56 items-center gap-1">
                      <TeamBurgee v-for="h in r.regatta.hosts" :key="h.slug" :slug="h.slug" size="xs" :label="h.schoolName" />
                      <span class="truncate text-slate-600">{{ r.regatta.hosts.map((h) => h.schoolName).join(', ') }}</span>
                    </span>
                  </td>
                  <td class="px-2 py-1 text-slate-600">
                    <RowLink :to="`/${r.regatta.season}/${r.regatta.slug}`" /><NuxtLink v-if="e.sailor" :to="`/profile/${e.sailor.slug}`">{{ e.sailor.name }}</NuxtLink
                    ><template v-else>{{ e.name }}</template>
                  </td>
                  <td class="hidden px-2 py-1 text-right text-slate-600 whitespace-nowrap tabular-nums sm:table-cell">{{ e.record ? recordText(e.record) : pts(e.points) }}</td>
                  <td class="px-2 py-1 text-right"><Placement :position="e.position" :of="r.regatta.entryCount" /></td>
                  <td
                    v-for="d in DIVISIONS.slice(0, maxDivisions)"
                    :key="d"
                    class="hidden px-2 py-1 text-right md:table-cell"
                  >
                    <Placement v-if="r.regatta.divisionCount > 1 && e.divisions[d]" :position="e.divisions[d]!.position" />
                  </td>
                </tr>
              </template>
            </template>
            <tr v-if="!data.regattas.length">
              <td :colspan="6 + maxDivisions" class="px-2 py-4 text-center text-slate-500">No regattas this season.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <AskToManage :team="data.team" class="mt-4" />
  </div>
</template>
