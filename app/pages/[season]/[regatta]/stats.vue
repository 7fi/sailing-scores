<script setup lang="ts">
import type { EntrySailor, RegattaStatsEntry } from '~~/shared/types/api'
import { ordinal, pts, seasonName } from '~~/shared/utils/format'
import { regattaPreview } from '~~/shared/utils/linkPreview'
import { useRegattaStats } from '~/services/regattas'
import type { Column } from '~/types/table'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error } = await useRegattaStats(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'No stats for this regatta', fatal: true })
useSeoMeta({ title: () => (data.value ? `Stats: ${data.value.regatta.name}` : 'Stats') })
useLinkPreview(() => data.value && regattaPreview(data.value.regatta, 'Stats'))

const entries = computed(() => new Map(data.value?.entries.map((e) => [e.id, e])))
const entry = (id: number) => entries.value.get(id)!
/** Whether the name of its boat is needed to tell which one it is. */
const several = (e: RegattaStatsEntry) => data.value!.entries.filter((o) => o.team.slug === e.team.slug).length > 1
const season = (slug: string) => seasonName(slug).toLowerCase()

interface Item {
  who?: RegattaStatsEntry
  division?: string | null
  sailors?: EntrySailor[]
  note: string
}
interface Line {
  label: string
  items: Item[]
}
const winner = computed(() => data.value?.entries.find((e) => e.position === 1))
/** How many times whoever won has. */
const titles = computed(() => {
  const { title: t, since } = data.value!.stats
  if (!t || !since) return ''
  if (!t.times) return `first title since at least ${season(since)}`
  return `${ordinal(t.times + 1)} title since ${season(since)}, ${t.row > 1 ? `${ordinal(t.row)} in a row` : `the last in ${season(t.last!)}`}`
})
/** By how much it was won, and since when it was. */
const margin = computed(() => {
  const l = data.value?.stats.lead
  if (!l) return ''
  const since = l.from === l.races ? 'ahead only after the last race' : l.from === 1 ? 'ahead from the first race' : `ahead since race ${l.from} of ${l.races}`
  return `${pts(l.margin)} ${l.margin === 1 ? 'point' : 'points'}, ${since}${l.changes ? `, with ${l.changes} lead ${l.changes === 1 ? 'change' : 'changes'}` : ''}`
})
const lines = computed((): Line[] => {
  const s = data.value?.stats
  if (!s) return []
  const line = (label: string, ...items: (Item | null | undefined | false)[]): Line => ({ label, items: items.filter((i) => !!i) })
  const place = (id: number) => ordinal(entry(id).position)
  const moved = (id: number | null) => id != null && { who: entry(id), note: `finished ${place(id)}, expected ${ordinal(entry(id).expected!)}` }
  return [
    line('Biggest upset', moved(s.upset)),
    line('Furthest below expected', moved(s.letdown)),
    line('Favorite', s.favorite != null && { who: entry(s.favorite), note: entry(s.favorite).position === 1 ? 'won it' : `finished ${place(s.favorite)}` }),
    line(
      'Least expected race win',
      s.race && { who: entry(s.race.entryId), sailors: s.race.sailors, note: `in race ${s.race.race}, expected ${ordinal(s.race.expected)} of ${s.race.of}` },
      s.match && {
        who: entry(s.match.winner),
        note: `beat ${entry(s.match.loser).team.schoolName}${s.match.round ? ` in ${s.match.round}` : ''}, with a chance of about ${Math.max(5, Math.round(s.match.chance * 20) * 5)}%`,
      },
    ),
    line('Winner', s.title && winner.value && { who: winner.value, note: titles.value }),
    line('Winning margin', s.lead && { note: margin.value }),
    line('Biggest comeback', s.comeback && { who: entry(s.comeback.entryId), note: `from ${ordinal(s.comeback.place)} after race ${s.comeback.after} to ${place(s.comeback.entryId)}` }),
    line('Most race wins', ...s.wins.map((w) => ({ who: entry(w.entryId), division: w.division, sailors: w.sailors, note: `${w.won} of ${w.races}` }))),
    line(`Best since ${s.since && season(s.since)}`, ...s.bests.map((b) => ({ who: entry(b.entryId), note: `${place(b.entryId)}, up from ${ordinal(b.before)} in ${season(b.season)}` }))),
  ].filter((l) => l.items.length)
})
const single = computed(() => !!data.value?.regatta.singlehanded)
/** Not for people sailing alone: a list of who did worse than their rating says is no fun to be on. */
const expected = computed(() => !!data.value?.stats.ratedOn && !single.value)
/** What the expected places come from. */
const how = computed(() =>
  data.value?.regatta.scoring === 'team'
    ? "The order of the teams' team racing ratings before the regatta."
    : "The order they'd finish in if every race went by the skippers' ratings before the regatta. It counts who sailed each race, so it knows of a change of skipper.",
)
const columns = computed((): Column<RegattaStatsEntry>[] => [
  { key: 'position', label: '#', sort: (e) => e.position, align: 'right' },
  { key: 'team', label: 'Team', sort: (e) => e.team.schoolName },
  { key: 'expected', label: 'Expected', sort: (e) => e.expected, align: 'right' },
  { key: 'moved', label: '+/−', sort: (e) => e.expected! - e.position, firstDir: 'desc', align: 'right' },
])
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <p v-if="!lines.length && !data.stats.conferences.length" class="text-[13px] text-slate-600">There's too little to go by for stats on this one.</p>
    <div v-else class="grid items-start gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,48rem)_auto] lg:justify-start">
      <div class="min-w-0 space-y-5">
        <section v-if="lines.length">
          <SectionHeading>Highlights</SectionHeading>
          <dl class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
            <div v-for="l in lines" :key="l.label" class="grid gap-x-2 px-2 py-1 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
              <dt class="text-slate-600">{{ l.label }}</dt>
              <dd class="space-y-0.5 tabular-nums">
                <p v-for="(item, i) in l.items" :key="i" class="text-slate-600">
                  <template v-if="item.who">
                    <span class="font-medium"><EntryLink v-if="item.who.sailor" :team="item.who.team" :name="item.who.name" :sailor="item.who.sailor" size="xs" /><TeamLink v-else :team="item.who.team" :suffix="several(item.who) ? item.who.name : null" size="xs" /></span>
                    <span v-if="item.division" class="font-medium text-slate-900">{{ ` ${item.division}` }}</span>
                    <template v-if="item.sailors?.length && !item.who.sailor"> (<template v-for="(s, j) in item.sailors" :key="s.slug"><template v-if="j">, </template><NuxtLink :to="`/profile/${s.slug}`">{{ s.name }}</NuxtLink></template>)</template>
                  </template>
                  {{ item.note }}
                </p>
              </dd>
            </div>
          </dl>
        </section>
        <section v-if="data.stats.conferences.length">
          <SectionHeading>Conferences</SectionHeading>
          <div class="inline-block max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
            <table class="text-[13px] leading-5">
              <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" class="px-2 py-1 text-left">Conference</th>
                  <th scope="col" class="px-2 py-1 text-right">{{ single ? 'Sailors' : 'Teams' }}</th>
                  <th scope="col" class="px-2 py-1 text-right whitespace-nowrap">Avg place</th>
                  <th v-if="expected" scope="col" class="px-2 py-1 text-right">Expected</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 tabular-nums">
                <tr v-for="c in data.stats.conferences" :key="c.name">
                  <td class="px-2 py-1">{{ c.name }}</td>
                  <td class="px-2 py-1 text-right text-slate-600">{{ c.teams }}</td>
                  <td class="px-2 py-1 text-right font-medium">{{ c.average.toFixed(1) }}</td>
                  <td v-if="expected" class="px-2 py-1 text-right text-slate-600">{{ c.expected?.toFixed(1) ?? '–' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <section v-if="expected" class="min-w-0">
        <SectionHeading><Hint :text="how">Expected and actual places</Hint></SectionHeading>
        <DataTable :columns="columns" :rows="data.entries" :row-key="(e) => e.id" fit>
          <template #cell-position="{ row }"><span class="font-semibold tabular-nums">{{ row.position }}</span></template>
          <template #cell-team="{ row }">
            <span class="flex items-center sm:whitespace-nowrap">
              <TeamLink :team="row.team" :suffix="several(row) ? row.name : null" stack />
            </span>
          </template>
          <template #cell-expected="{ row }"><span class="text-slate-600 tabular-nums">{{ row.expected }}</span></template>
          <template #cell-moved="{ row }"><RankChange :position="row.position" :previous="row.expected" :back="false" /></template>
        </DataTable>
      </section>
    </div>
  </div>
</template>
