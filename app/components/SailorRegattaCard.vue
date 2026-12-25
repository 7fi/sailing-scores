<script setup lang="ts">
import type { FollowedBoat, FollowedRegatta, Placing, SailorBoat, SailorRegatta, StandingNeighbor } from '~~/shared/types/api'
import { dateRange, ordinal, pts, raceRanges } from '~~/shared/utils/format'

/**
 * One regatta from a sailor's side, for people following them: where and when, which boat
 * and who with, where the team stands and how far the teams either side are, and the boat's
 * race-by-race finishes. `compact` is the shorter form for the recent-races list.
 *
 * On a profile, `sailor` is whose it is. On the Following page the item is a FollowedRegatta, and
 * each boat names the sailors in it that you follow.
 */
const props = withDefaults(defineProps<{ item: SailorRegatta | FollowedRegatta; sailor?: string; compact?: boolean }>(), {
  sailor: '',
  compact: false,
})
type Boat = SailorBoat | FollowedBoat

const r = computed(() => props.item.regatta)
const to = computed(() => `/${r.value.season}/${r.value.slug}`)
const firstName = computed(() => props.sailor.split(' ')[0])
const scored = computed(() => props.item.standing?.points != null)

/** "Bruins 2" keeps its number; a lone entry is just the school. */
const entryNumber = (name: string) => name.match(/\s(\d+)$/)?.[1]
const year = (y: number | null) => (y ? `'${String(y).slice(2)}` : '')

const mine = (b: Boat) => b.races.filter((x) => x.aboard).map((x) => x.number)
/** A boatmate's races are worth saying only when they differ from the sailor's own. */
const partial = (b: Boat, races: number[]) => {
  const own = mine(b)
  return races.length !== own.length || races.some((n, i) => n !== own[i])
}
const satOut = (b: Boat) => b.races.some((x) => !x.aboard)
/** "Anna", or whoever you follow in the boat: "Anna and Ben". */
const aboardNames = (b: Boat) => ('followed' in b ? b.followed.map((f) => f.name.split(' ')[0]).join(' and ') : firstName.value)
/** "skipper", or "skipper (races 1–6) and crew (races 7–8)" for a sailor who swapped. */
const roleText = (roles: SailorBoat['roles']) =>
  roles.length === 1 ? roles[0]!.role : roles.map((r) => `${r.role} (races ${raceRanges(r.races)})`).join(' and ')
/** The same for a named sailor: "skipper", "crew, races 1–6" if they sat some out, "skipper races 1–6, crew races 7–8". */
const followedRole = (b: Boat, roles: SailorBoat['roles']) =>
  roles.length === 1
    ? `${roles[0]!.role}${roles[0]!.races.length < b.races.length ? `, races ${raceRanges(roles[0]!.races)}` : ''}`
    : roles.map((r) => `${r.role} races ${raceRanges(r.races)}`).join(', ')
const separator = (i: number, n: number) => (i === 0 ? '' : i === n - 1 ? ' and ' : ', ')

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
    <header class="flex flex-wrap items-baseline gap-x-2 border-b border-slate-100 px-2.5 py-1.5" :class="{ 'bg-slate-50': !compact }">
      <span v-if="item.when" class="text-[11px] font-semibold tracking-wide uppercase" :class="item.when === 'Racing now' ? 'text-navy-700' : 'text-slate-500'">{{
        item.when
      }}</span>
      <NuxtLink :to="to" class="font-semibold">{{ r.name }}</NuxtLink>
      <span class="text-xs text-slate-500">
        {{ dateRange(r.startDate, r.endDate) }}<template v-if="r.venue"> · {{ r.venue.name }}</template>
        <template v-if="r.status === 'final'"> · Final</template>
      </span>
      <span v-if="compact && item.standing?.position" class="ml-auto text-xs whitespace-nowrap text-slate-600">
        {{ ordinal(item.standing.position) }} of {{ item.standing.of
        }}<template v-for="b in item.boats" :key="b.division"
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
      <template v-else>
        <p v-for="b in item.boats" :key="b.division" class="text-slate-700">
          <span class="mr-1 inline-flex align-middle"><DivisionTag :division="b.division" /></span>
          <template v-if="'followed' in b"
            ><span v-for="(f, i) in b.followed" :key="f.slug"
              >{{ separator(i, b.followed.length) }}<NuxtLink :to="`/profile/${f.slug}`" class="font-semibold">{{ f.name }}</NuxtLink
              ><span class="text-xs text-slate-500">{{ ` (${followedRole(b, f.roles)})` }}</span></span
            ></template
          ><span v-else class="first-letter:uppercase">{{ roleText(b.roles) }}</span>{{ ' for ' }}
          <TeamLink :team="item.team" :suffix="entryNumber(item.entryName)" size="xs" />
          <template v-if="b.boatmates.length">
            {{ ' with ' }}<span v-for="(m, i) in b.boatmates" :key="m.slug"
              >{{ separator(i, b.boatmates.length) }}<NuxtLink :to="`/profile/${m.slug}`">{{ m.name }}</NuxtLink
              ><span class="text-xs text-slate-400">{{ m.gradYear ? ` ${year(m.gradYear)}` : '' }}</span
              ><span class="text-xs text-slate-500">{{ ` (${m.role}${partial(b, m.races) ? `, races ${raceRanges(m.races)}` : ''})` }}</span></span
            >
          </template>
        </p>
      </template>

      <!-- How it's going -->
      <p v-if="!scored && r.status !== 'final'" class="text-slate-500">No races scored yet.</p>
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
      <p v-if="!compact" class="text-xs">
        <NuxtLink :to="to">Standings</NuxtLink> · <NuxtLink :to="`${to}/full-scores`">Full scores</NuxtLink>
      </p>
    </div>
  </article>
</template>
