<script setup lang="ts">
import { championshipPath, parseYearSlug } from '~~/shared/championships/names'
import { personName, stateText, yearLabel } from '~~/shared/championships/text'
import type { Championship, ManageChampionships } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { championshipsPreview } from '~~/shared/utils/linkPreview'
import { useChampionships } from '~/services/championships'

definePageMeta({ validate: (route) => !route.params.year || parseYearSlug(String(route.params.year)) !== null })

const route = useRoute()
const { data, error } = await useChampionships(() => (route.params.year ? String(route.params.year) : undefined))
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Championships not found', fatal: true })

/** An admin's copy, fresh after each change. The public one can be half a minute old. */
const managed = ref<ManageChampionships | null>(null)
const shown = computed(() => (managed.value && managed.value.year === data.value?.year ? managed.value : data.value))
const me = useMe()

useSeoMeta({ title: () => (data.value ? `National championships ${yearLabel(data.value.year)}` : 'National championships') })
useLinkPreview(() => data.value && championshipsPreview(data.value))

const index = computed(() => shown.value?.years.indexOf(shown.value.year) ?? -1)
const newer = computed(() => shown.value?.years[index.value - 1])
const older = computed(() => shown.value?.years[index.value + 1])
const arrow = 'inline-flex size-6 items-center justify-center rounded border border-slate-300 bg-surface text-slate-600 hover:bg-slate-50 hover:no-underline'

const STAGES = { east: 'Eastern semifinal', west: 'Western semifinal', semifinal: 'Semifinal', final: 'Results' }
const missedText = (c: Championship, from: 'field' | 'final') =>
  c.missed.filter((m) => m.from === from).map((m) => ({ ...m, text: `${personName(m)} (${ordinal(m.place)}${m.at === 'semifinal' ? '' : `, ${m.at}`})` }))
/** Whose conference championship isn't here, as "NEISA's and SEISA's championships aren't". */
const without = (c: Championship) => {
  const names = c.noResults.map((n) => `${n}'s`)
  const all = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
  return `${all} championship${names.length > 1 ? "s aren't" : " isn't"}`
}
</script>

<template>
  <div v-if="shown">
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h1 class="text-xl font-bold tracking-tight">National championships {{ yearLabel(shown.year) }}</h1>
      <nav class="inline-flex items-center gap-1 text-[13px]" aria-label="School year">
        <NuxtLink v-if="older" :to="championshipPath(older)" :class="arrow" :title="yearLabel(older)" :aria-label="`School year before: ${yearLabel(older)}`">‹</NuxtLink>
        <span v-else :class="[arrow, 'pointer-events-none opacity-40']" aria-hidden="true">‹</span>
        <select
          :value="shown.year"
          class="input h-6"
          aria-label="School year"
          @change="navigateTo(championshipPath(Number(($event.target as HTMLSelectElement).value)))"
        >
          <option v-for="y in shown.years" :key="y" :value="y">{{ yearLabel(y) }}</option>
        </select>
        <NuxtLink v-if="newer" :to="championshipPath(newer)" :class="arrow" :title="yearLabel(newer)" :aria-label="`School year after: ${yearLabel(newer)}`">›</NuxtLink>
        <span v-else :class="[arrow, 'pointer-events-none opacity-40']" aria-hidden="true">›</span>
      </nav>
    </div>

    <div class="mb-5 w-fit max-w-full rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5">
        <tbody class="divide-y divide-slate-100">
          <tr v-for="c in shown.championships" :key="c.key" class="row">
            <th scope="row" class="px-2 py-1 text-left font-medium">
              <RowLink :to="`#${c.key}`" />
              <a :href="`#${c.key}`">{{ c.name }}</a>
            </th>
            <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 sm:table-cell">{{ c.startDate ? dateRange(c.startDate, c.endDate!) : '' }}</td>
            <td class="px-2 py-1 text-slate-700">
              <span v-if="c.winner" class="inline-flex items-center gap-1.5"><TeamBurgee :slug="c.winner.team.slug" size="xs" />{{ stateText(c) }}</span>
              <template v-else>{{ stateText(c) }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <section v-for="c in shown.championships" :id="c.key" :key="c.key" class="mb-6 scroll-mt-16">
      <h2 class="text-base font-semibold text-slate-900">{{ c.name }}</h2>
      <p class="mb-1.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-slate-600">
        <span>{{ stateText(c) }}</span>
        <template v-if="c.startDate">
          <span aria-hidden="true">·</span>
          <span>{{ dateRange(c.startDate, c.endDate!, true) }}</span>
        </template>
        <template v-if="c.venue">
          <span aria-hidden="true">·</span>
          <NuxtLink :to="`/venue/${c.venue.slug}`">{{ c.venue.name }}</NuxtLink>
        </template>
        <template v-if="c.hosts.length">
          <span aria-hidden="true">·</span>
          <span>Host</span>
          <TeamLink v-for="h in c.hosts" :key="h.slug" :team="h" size="xs" />
        </template>
        <template v-for="r in c.regattas" :key="r.slug">
          <span aria-hidden="true">·</span>
          <NuxtLink :to="`/${r.season}/${r.slug}`" :title="r.name">{{ r.status === 'scheduled' && r.stage === 'final' ? 'Regatta page' : STAGES[r.stage] }}</NuxtLink>
        </template>
      </p>

      <ChampionshipField v-if="c.rows.length" :championship="c" />
      <template v-if="c.toCome.length || c.atLarge">
        <h3 v-if="c.rows.length" class="mt-2 mb-1 text-[13px] font-medium text-slate-700">Still to come</h3>
        <ChampionshipToCome :championship="c" />
      </template>

      <div class="mt-1.5 max-w-3xl space-y-0.5 text-xs text-slate-600">
        <p v-for="from in (['final', 'field'] as const)" v-show="missedText(c, from).length" :key="from">
          First outside {{ from === 'final' ? 'the final' : 'the places' }}:
          <template v-for="(m, i) in missedText(c, from)" :key="m.text"
            ><template v-if="i">, </template><NuxtLink :to="`/${m.regatta.season}/${m.regatta.slug}`">{{ m.text }}</NuxtLink></template
          >.
        </p>
        <p v-if="c.notGoing.length">Not going: {{ c.notGoing.map((n) => personName(n) + (n.note ? ` (${n.note})` : '')).join(', ') }}.</p>
        <p v-if="c.state === 'qualifying' && c.rows.length">
          A place can be turned down, and a team that isn't a Regional or Cross Regional ICSA member can't use one, so these aren't certain until the field is announced.
        </p>
        <p v-if="c.state === 'missing'">This championship's results aren't here, so these are the places earned and not who sailed.</p>
        <p v-if="c.openEntry">Anyone could enter that year.</p>
        <p v-else-if="!c.hasRule && c.state !== 'cancelled'">
          {{ c.state === 'upcoming' || c.state === 'qualifying' ? "This year's rules for who gets in aren't here yet." : "No record found of how places were given that year, so how each got in isn't known." }}
        </p>
        <p v-if="c.noResults.length">{{ without(c) }} in the results here.</p>
        <p v-if="c.total && c.rows.length > c.total">{{ c.rows.length }} sailed, for {{ c.total }} places in the rules.</p>
        <p v-if="c.why">{{ c.why }}</p>
        <p v-if="c.sources.length">
          {{ c.state === 'cancelled' ? 'Source' : 'Rules' }}:
          <template v-for="(s, i) in c.sources" :key="s.url"><template v-if="i">, </template><a :href="s.url" target="_blank" rel="noopener">{{ s.title }}</a></template>
        </p>
      </div>
    </section>

    <ChampionshipAdmin v-if="me.isAdmin && data" :key="data.year" :year="data.year" @loaded="managed = $event" />
  </div>
</template>
