<script setup lang="ts">
import type { EditionResult, RegattaEdition } from '~~/shared/types/api'
import { DIVISIONS } from '~~/shared/scoring/types'
import { entryNumber, ordinal, seasonName } from '~~/shared/utils/format'
import { regattaPreview } from '~~/shared/utils/linkPreview'
import { otherNamesOf, resultsOf, teamHistories, type TeamHistory } from '~~/shared/utils/regattaHistory'
import { recordText } from '~~/shared/utils/teamRacing'
import { useRegattaHistory } from '~/services/regattas'
import type { Column } from '~/types/table'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const router = useRouter()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error } = await useRegattaHistory(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `History: ${data.value.regatta.name}` : 'History') })
useLinkPreview(() => data.value && regattaPreview(data.value.regatta, 'History'))

const editions = computed(() => data.value?.editions ?? [])
const single = computed(() => !!data.value?.regatta.singlehanded)
const teams = computed(() => teamHistories(editions.value))
/** What else it went by, which shows why this is the same event. A championship has a new name most years, and that says nothing. */
const names = computed(() => {
  const all = data.value?.named ? otherNamesOf(data.value.regatta.name, editions.value) : []
  return all.length > 2 ? [all[0]!, 'other names'] : all
})

// ------------------------------------------------------------ one team
const picked = computed(() => teams.value.find((t) => t.team.slug === route.query.team) ?? null)
const pick = (slug: string | null) => ({ query: { ...route.query, team: slug ?? undefined } })
const team = computed<string | null>({ get: () => picked.value?.team.slug ?? null, set: (slug) => navigateTo(pick(slug), { replace: true }) })
const items = computed(() => teamPickItems(teams.value.map((t) => ({ ...t.team, conference: null })), (t) => t.slug))
const me = useMe()
const mine = computed(() => myTeams(me.value).map((t) => t.slug))

const season = (slug: string) => seasonName(slug).toLowerCase()
const listed = new Intl.ListFormat('en-US')
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

// ------------------------------------------------------------ every time it was sailed
const placed = (e: RegattaEdition, place: number) => e.results.filter((r) => r.position === place)
/** "Brown 2" where a school had several boats. */
const label = (e: RegattaEdition, r: EditionResult) => (resultsOf(e, r.team.slug).length > 1 ? entryNumber(r.name) : null)
/** "A 4 · B 9", or a team racing record. */
const details = (r: EditionResult) =>
  r.record ? recordText(r.record) : DIVISIONS.flatMap((d) => (r.divisions?.[d] ? `${d} ${r.divisions[d]}` : [])).join(' · ')
const isThis = (e: RegattaEdition) => e.season === regatta.value.season && e.slug === regatta.value.slug

/** Whether it's ever anywhere else. */
const travels = computed(() => new Set(editions.value.map((e) => e.venue)).size > 1)
/** A picked team's places take the room of second and third. There's none for the venue where the two tables have just come side by side. */
const columns = computed((): Column<RegattaEdition>[] => [
  { key: 'season', label: 'Season', sort: (e) => e.startDate, firstDir: 'desc' },
  ...(picked.value ? [{ key: 'picked', label: picked.value.team.schoolName, sort: (e: RegattaEdition) => resultsOf(e, picked.value!.team.slug)[0]?.position ?? null }] : []),
  { key: 'first', label: 'Winner', sort: (e) => e.results[0]?.sailor?.name ?? e.results[0]?.team.schoolName ?? null, class: single.value && picked.value ? 'hidden sm:table-cell' : '' },
  ...(picked.value ? [] : [{ key: 'second', label: '2nd', class: 'hidden md:table-cell' }, { key: 'third', label: '3rd', class: 'hidden md:table-cell' }]),
  ...(!travels.value || (single.value && !picked.value) ? [] : [{ key: 'venue', label: 'Venue', sort: (e: RegattaEdition) => e.venue, class: 'hidden lg:max-xl:table-cell min-[1400px]:table-cell' }]),
  { key: 'teams', label: single.value ? 'Sailors' : 'Teams', sort: (e) => e.results.length, firstDir: 'desc', align: 'right', class: 'hidden sm:table-cell' },
  ...(editions.value.some((e) => e.strength != null) ? [{ key: 'strength', label: 'Strength', sort: (e: RegattaEdition) => e.strength, firstDir: 'desc' as const, align: 'right' as const, class: 'hidden sm:table-cell' }] : []),
])

// ------------------------------------------------------------ every team
const SHORT = 10
const all = ref(false)
const shownTeams = computed(() => (all.value || teams.value.length <= SHORT + 2 ? teams.value : teams.value.filter((t, i) => i < SHORT || t === picked.value)))
const togglePath = (t: TeamHistory) => router.resolve(pick(t === picked.value ? null : t.team.slug)).fullPath
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <div class="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
      <SearchSelect v-model="team" :items="items" :suggested="mine" clearable placeholder="Find a team…" label="Team" class="w-full sm:w-64" />
      <p v-if="picked" class="text-slate-600 tabular-nums" aria-live="polite">
        <NuxtLink :to="`/teams/${picked.team.slug}`" class="font-semibold">{{ picked.team.schoolName }}</NuxtLink>
        sailed {{ picked.sailed }} of the {{ editions.length }}<template v-if="picked.wins">, won {{ times(picked.wins) }}</template><template v-else>, best place {{ ordinal(picked.best) }} in {{ season(picked.bestIn) }}</template><template v-if="picked.sailed > 1">, average place {{ picked.average.toFixed(1) }}</template>
      </p>
      <p v-else class="text-slate-600">
        {{ editions.length === 1 ? `Results from ${season(editions[0]!.season)}` : `Sailed ${editions.length} times since ${season(editions.at(-1)!.season)}` }}<template v-if="names.length">, also as {{ listed.format(names) }}</template>.
      </p>
    </div>
    <div class="grid items-start gap-x-5 gap-y-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section class="min-w-0">
        <SectionHeading>Results</SectionHeading>
        <DataTable :columns="columns" :rows="editions" :row-key="(e) => e.season" :row-link="(e) => `/${e.season}/${e.slug}`" :row-class="(e) => (isThis(e) ? 'bg-navy-50' : '')">
          <template #cell-season="{ row }">
            <span class="whitespace-nowrap text-navy-700" :class="{ 'font-semibold': isThis(row) }">{{ seasonName(row.season) }}</span>
          </template>
          <template #cell-picked="{ row }">
            <template v-for="(r, i) in resultsOf(row, picked!.team.slug)" :key="i">
              <span class="block whitespace-nowrap tabular-nums">
                <span class="font-semibold">{{ ordinal(r.position) }}</span>
                <span v-if="r.sailor || details(r)" class="ml-1.5 text-xs text-slate-500">{{ r.sailor?.name ?? details(r) }}</span>
              </span>
            </template>
            <span v-if="!resultsOf(row, picked!.team.slug).length" class="text-slate-400">–</span>
          </template>
          <template v-for="(place, key) in { first: 1, second: 2, third: 3 }" :key="key" #[`cell-${key}`]="{ row }">
            <span v-for="(r, i) in placed(row, place)" :key="i" class="flex sm:whitespace-nowrap" :class="{ 'font-medium': place === 1 }">
              <EntryLink v-if="r.sailor && place === 1" :team="r.team" :name="r.name" :sailor="r.sailor" size="xs" stack />
              <span v-else-if="r.sailor" class="inline-flex items-center gap-1.5"><TeamBurgee :slug="r.team.slug" size="xs" /><NuxtLink :to="`/profile/${r.sailor.slug}`">{{ r.sailor.name }}</NuxtLink></span>
              <TeamLink v-else :team="r.team" :suffix="label(row, r)" size="xs" />
            </span>
            <span v-if="!placed(row, place).length" class="text-slate-400">–</span>
          </template>
          <template #cell-venue="{ row }"><span class="whitespace-nowrap text-slate-600">{{ row.venue }}</span></template>
          <template #cell-teams="{ row }"><span class="text-slate-600 tabular-nums">{{ row.results.length }}</span></template>
          <template #cell-strength="{ row }"><span class="text-slate-600 tabular-nums">{{ row.strength ?? '–' }}</span></template>
        </DataTable>
      </section>
      <section class="min-w-0">
        <SectionHeading>Teams<span class="font-normal normal-case">{{ teams.length }}</span></SectionHeading>
        <div class="overflow-hidden rounded border border-slate-200 bg-surface">
          <table class="w-full text-[13px] leading-5">
            <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" class="px-2 py-1 text-left">Team</th>
                <th scope="col" class="px-1.5 py-1 text-right">Sailed</th>
                <th scope="col" class="px-1.5 py-1 text-right">Wins</th>
                <th scope="col" class="px-1.5 py-1 text-right whitespace-nowrap">Top 3</th>
                <th scope="col" class="px-1.5 py-1 text-right">Best</th>
                <th scope="col" class="px-1.5 py-1 text-right"><Hint text="Average place. When a team had several boats, its best one counts.">Avg</Hint></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 tabular-nums">
              <tr v-for="t in shownTeams" :key="t.team.slug" class="row" :class="{ 'bg-navy-50': t === picked }">
                <td class="w-full max-w-0 px-2 py-1">
                  <NuxtLink :to="togglePath(t)" replace class="row-link" :aria-label="t === picked ? 'Show no team' : `Show how ${t.team.schoolName} did`" :aria-current="t === picked ? 'true' : undefined" />
                  <TeamLink :team="t.team" size="xs" plain class="max-w-full text-navy-700" :class="{ 'font-semibold': t === picked }" />
                </td>
                <td class="px-1.5 py-1 text-right text-slate-600">{{ t.sailed }}</td>
                <td class="px-1.5 py-1 text-right" :class="t.wins ? 'font-semibold' : 'text-slate-400'">{{ t.wins }}</td>
                <td class="px-1.5 py-1 text-right" :class="t.topThree ? '' : 'text-slate-400'">{{ t.topThree }}</td>
                <td class="px-1.5 py-1 text-right">{{ t.best }}</td>
                <td class="px-1.5 py-1 text-right text-slate-600">{{ t.average.toFixed(1) }}</td>
              </tr>
            </tbody>
          </table>
          <button v-if="shownTeams.length < teams.length" type="button" class="btn-link w-full border-t border-slate-100 px-2 py-1 text-left" @click="all = true">Show all {{ teams.length }}</button>
        </div>
      </section>
    </div>
  </div>
</template>
