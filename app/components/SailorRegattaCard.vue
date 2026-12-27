<script setup lang="ts">
import type { Lineup, Placing, SailorBoat, SailorRegatta, StandingNeighbor } from '~~/shared/types/api'
import { dateRange, ordinal, pts, raceRanges } from '~~/shared/utils/format'
import { recordText } from '~~/shared/utils/teamRacing'

/**
 * One regatta from a sailor's side, for people following them: where and when, which boat
 * and who with, where the team stands and how far the teams either side are, and the boat's
 * race-by-race finishes. In team racing it's the pairs they sailed in, the team's record and its
 * races against each opponent. `compact` is the shorter form for the recent-races list, and `bare` is what
 * goes under a row that already has the regatta's name.
 *
 * On a profile, `sailor` is whose it is. On the Following page there's none, and
 * each boat names the sailors in it that you follow.
 */
const props = withDefaults(defineProps<{ item: SailorRegatta; sailor?: string; compact?: boolean; bare?: boolean }>(), {
  sailor: '',
  compact: false,
  bare: false,
})

const r = computed(() => props.item.regatta)
const to = computed(() => `/${r.value.season}/${r.value.slug}`)
const firstName = computed(() => props.sailor.split(' ')[0])
const scored = computed(() => props.item.standing?.points != null)
const team = computed(() => props.item.teamRacing ?? null)

/** What the lineup texts need, for a boat or in team racing all of a team's. */
type Crews = Pick<SailorBoat, 'lineups'>
const satOut = (b: SailorBoat) => b.races.some((x) => !x.aboard)
/** One line says it all when the same people sailed every race; otherwise each lineup gets its own, with its races. */
const changed = (b: SailorBoat) => b.lineups.length > 1 || satOut(b)
const own = (l: Lineup) => l.sailors.filter((s) => s.own)
const others = (l: Lineup) => l.sailors.filter((s) => !s.own)
/** "Anna", or whoever you follow in the boat: "Anna and Ben". */
const aboardNames = (b: Crews) => [...new Set(b.lineups.flatMap(own).map((s) => s.name.split(' ')[0]))].join(' and ')
/** "skipper", or "skipper and crew" for a sailor who swapped. */
const roleText = (b: Crews) => [...new Set(b.lineups.flatMap(own).map((s) => s.role))].join(' and ')

const neighborText = (n: StandingNeighbor, side: 'ahead' | 'behind') =>
  n.gap === 0 ? 'tied on points with' : side === 'ahead' ? `${pts(n.gap)} ${n.gap === 1 ? 'pt' : 'pts'} behind` : `${pts(n.gap)} ${n.gap === 1 ? 'pt' : 'pts'} ahead of`

const placingRows = computed(() => {
  const rows: { label: string; placing: Placing }[] = []
  if (props.item.standing) rows.push({ label: 'Overall', placing: props.item.standing })
  for (const b of props.item.boats) if (b.standing) rows.push({ label: `${b.division} Division`, placing: b.standing })
  return rows
})
</script>

<template>
  <article class="rounded border border-slate-200 bg-surface text-[13px] leading-5">
    <!-- Where and when -->
    <header v-if="!bare" class="flex flex-wrap items-baseline gap-x-2 border-b border-slate-100 px-2.5 py-1.5" :class="{ 'bg-slate-50': !compact }">
      <span v-if="item.when" class="text-[11px] font-semibold tracking-wide uppercase" :class="item.when === 'Racing now' ? 'text-navy-700' : 'text-slate-500'">{{
        item.when
      }}</span>
      <NuxtLink :to="to" class="font-semibold">{{ r.name }}</NuxtLink>
      <span class="text-xs text-slate-500">
        {{ dateRange(r.startDate, r.endDate) }}<template v-if="r.venue"> · {{ r.venue.name }}</template>
        <template v-if="r.status === 'final'"> · Final</template>
      </span>
      <span v-if="compact && item.standing?.position" class="ml-auto text-xs whitespace-nowrap text-slate-600">
        {{ ordinal(item.standing.position) }} of {{ item.standing.of }}<template v-if="team?.record"> · {{ recordText(team.record) }}</template
        ><template v-for="b in item.boats" :key="b.division"
          ><template v-if="b.standing?.position"> · {{ ordinal(b.standing.position) }} in {{ b.division }}</template></template
        >
      </span>
    </header>

    <div class="space-y-1.5 px-2.5 py-1.5">
      <!-- Which boat, and who with -->
      <p v-if="!item.posted" class="text-slate-700">
        <TeamLink :team="item.team" :suffix="item.teamEntries > 1 ? `${item.teamEntries} boats` : null" size="xs" />
        {{ item.teamEntries > 1 ? 'are' : 'is' }} entered.
        <span class="text-slate-500">Sailors haven't been posted yet, so we don't know if {{ firstName }} is sailing.</span>
      </p>
      <template v-else-if="team">
        <div class="text-slate-700">
          <p>
            <template v-if="sailor"><span class="inline-block first-letter:uppercase">{{ roleText(team) }}</span>{{ ' for ' }}</template>
            <TeamLink :team="item.team" :suffix="entryNumber(item.entryName)" size="xs" />
            <template v-if="sailor && team.lineups.length === 1 && others(team.lineups[0]!).length">{{ ' with ' }}<LineupNames :sailors="others(team.lineups[0]!)" /></template>
          </p>
          <!-- Pairs change from race to race, so they come with how many races they sailed rather than which. -->
          <ul v-if="!sailor || team.lineups.length > 1" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
            <li v-for="(l, i) in team.lineups" :key="i" class="col-span-2 grid grid-cols-subgrid items-baseline">
              <span class="text-xs text-slate-500 tabular-nums" :title="`Races ${raceRanges(l.races)}`">{{ l.races.length }} {{ l.races.length === 1 ? 'race' : 'races' }}</span>
              <span><LineupNames :sailors="l.sailors" /></span>
            </li>
          </ul>
        </div>
      </template>
      <template v-else>
        <div v-for="b in item.boats" :key="b.division" class="text-slate-700">
          <p>
            <span class="mr-1 inline-flex align-middle"><DivisionTag :division="b.division" /></span>
            <template v-if="sailor"><span class="inline-block first-letter:uppercase">{{ roleText(b) }}</span>{{ ' for ' }}</template>
            <template v-else-if="!changed(b)"><LineupNames :sailors="own(b.lineups[0]!)" />{{ ' for ' }}</template>
            <TeamLink :team="item.team" :suffix="entryNumber(item.entryName)" size="xs" />
            <template v-if="!changed(b) && others(b.lineups[0]!).length">{{ ' with ' }}<LineupNames :sailors="others(b.lineups[0]!)" /></template>
          </p>
          <!-- Who sailed with whom, when it changed during the regatta -->
          <ul v-if="changed(b)" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
            <li v-for="l in b.lineups" :key="l.races[0]" class="col-span-2 grid grid-cols-subgrid items-baseline">
              <span class="text-xs text-slate-500 tabular-nums">{{ l.races.length === 1 ? 'Race' : 'Races' }} {{ raceRanges(l.races) }}</span>
              <span><LineupNames :sailors="l.sailors" /></span>
            </li>
          </ul>
        </div>
      </template>

      <!-- How it's going -->
      <template v-if="team">
        <p v-if="!team.races.some((x) => x.result)" class="text-slate-500">No races sailed yet.</p>
        <p v-else-if="!compact || team.races.some((x) => x.result && !x.aboard)">
          <template v-if="!compact && item.standing">
            <span class="font-semibold">{{ item.standing.position ? ordinal(item.standing.position) : '–' }}</span>
            <span class="text-slate-500"> of {{ item.standing.of }}<template v-if="team.record"> · {{ recordText(team.record) }}</template></span>
          </template>
          <span v-if="team.races.some((x) => x.result && !x.aboard)" class="text-slate-500">
            <template v-if="!compact && item.standing"> · </template>{{ recordText(team.ownRecord) }} in races {{ aboardNames(team) }} sailed
          </span>
        </p>
        <SailorTeamRaces :racing="team" :aboard-names="aboardNames(team)" />
      </template>
      <p v-else-if="!scored && r.status !== 'final'" class="text-slate-500">No races scored yet.</p>
      <div v-else-if="!compact && placingRows.length" class="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 sm:grid-cols-[auto_auto_minmax(0,1fr)]">
        <template v-for="row in placingRows" :key="row.label">
          <span class="text-[11px] font-semibold text-slate-500">{{ row.label }}</span>
          <span class="whitespace-nowrap">
            <span class="font-semibold">{{ row.placing.position ? ordinal(row.placing.position) : '–' }}</span>
            <span class="text-slate-500"> of {{ row.placing.of }} · {{ pts(row.placing.points) }} pts</span>
          </span>
          <!-- Under the place on phones, beside it from there up. -->
          <span class="col-start-2 flex min-w-0 flex-wrap gap-x-3 text-xs text-slate-600 sm:col-start-auto">
            <span v-if="row.placing.ahead" class="inline-flex min-w-0 items-center gap-1">
              <span class="whitespace-nowrap">{{ neighborText(row.placing.ahead, 'ahead') }}</span>
              <TeamBurgee :slug="row.placing.ahead.team.slug" size="xs" />
              <span class="truncate">{{ row.placing.ahead.team.schoolName }} {{ entryNumber(row.placing.ahead.entryName) }}</span>
              <span class="text-slate-400">({{ row.placing.ahead.position ? ordinal(row.placing.ahead.position) : '–' }})</span>
            </span>
            <span v-if="row.placing.behind" class="inline-flex min-w-0 items-center gap-1">
              <span class="whitespace-nowrap">{{ neighborText(row.placing.behind, 'behind') }}</span>
              <TeamBurgee :slug="row.placing.behind.team.slug" size="xs" />
              <span class="truncate">{{ row.placing.behind.team.schoolName }} {{ entryNumber(row.placing.behind.entryName) }}</span>
              <span class="text-slate-400">({{ row.placing.behind.position ? ordinal(row.placing.behind.position) : '–' }})</span>
            </span>
          </span>
        </template>
      </div>

      <!-- The boat's finishes, race by race -->
      <div v-for="b in item.boats.filter((x) => x.races.length)" :key="`f${b.division}`" class="flex items-start gap-2">
        <span v-if="item.boats.length > 1" class="pt-3.5"><DivisionTag :division="b.division" /></span>
        <div class="max-w-full overflow-x-auto">
          <table class="text-center tabular-nums">
            <thead class="text-[10px] text-slate-400">
              <tr>
                <th v-for="x in b.races" :key="x.number" scope="col" class="min-w-6 px-0.5 font-normal">{{ x.number }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td
                  v-for="x in b.races"
                  :key="x.number"
                  class="min-w-6 px-0.5"
                  :class="[
                    !x.aboard ? 'text-faint' : x.code ? 'text-red-700' : x.points === 1 ? 'font-semibold' : '',
                    !x.counted && 'italic',
                  ]"
                  :title="`Race ${x.number}: ${x.code ? `${x.code}, ` : ''}${pts(x.points)} pts${x.aboard ? '' : ` (${aboardNames(b)} sat out)`}${x.counted ? '' : ', not counted yet'}`"
                >
                  {{ pts(x.points) }}<sup v-if="x.code" class="ml-px text-[8px]">{{ x.code }}</sup>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p v-if="!compact && item.boats.some(satOut)" class="text-xs text-slate-500">
        Faded races are ones {{ [...new Set(item.boats.filter(satOut).map(aboardNames))].join(' or ') }} sat out.
      </p>
      <p v-if="!compact" class="text-xs text-slate-500">
        <template v-if="bare"
          >{{ dateRange(r.startDate, r.endDate) }}<template v-if="r.venue"> at <NuxtLink :to="`/venue/${r.venue.slug}`">{{ r.venue.name }}</NuxtLink></template> · </template
        ><NuxtLink :to="to">Standings</NuxtLink> · <NuxtLink :to="`${to}/full-scores`">Full scores</NuxtLink>
      </p>
    </div>
  </article>
</template>
