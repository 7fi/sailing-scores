<script setup lang="ts">
import type { FollowedBoat, StandingRow, TeamRacing } from '~~/shared/types/api'
import type { LiveChanges } from '~/composables/useLiveChanges'
import type { Column } from '~/types/table'
import { codeText } from '~~/shared/scoring/codes'
import { raceRanges } from '~~/shared/utils/format'
import { countedRaces, recordText, winPercent, winShare } from '~~/shared/utils/teamRacing'

/**
 * A team racing regatta's ranking: each team's record, and how it did against every other team (not with `compact`).
 * `plain` has no links.
 * `live` while it's being sailed: `changes` marks who has moved, `followed` highlights teams the visitor follows someone on.
 */
const props = withDefaults(
  defineProps<{ standings: StandingRow[]; racing: TeamRacing; compact?: boolean; plain?: boolean; live?: boolean; changes?: LiveChanges | null; followed?: FollowedBoat[] }>(),
  { changes: null, followed: () => [] },
)
const followedIds = computed(() => new Set(props.live ? props.followed.map((b) => b.entryId) : []))
const rowClass = (r: StandingRow) =>
  [followedIds.value.has(r.entryId) && 'bg-navy-50 font-semibold', props.live && props.changes?.moved[r.entryId] && 'fade-new'].filter(Boolean).join(' ')

const ranked = computed(() => props.standings.some((s) => s.position != null))
const sailed = computed(() => countedRaces(props.racing).filter((r) => r.result))
const groups = computed(() => new Set(props.standings.map((s) => s.group)).size)
const tiebreaks = computed(() => props.standings.filter((s) => s.tiebreakNote))
const penalties = computed(() =>
  props.standings.flatMap((s) => props.racing.penalties.filter((p) => p.entryId === s.entryId && onRecord(p)).map((p) => ({ ...p, team: s }))),
)
const penalized = computed(() => new Set(penalties.value.map((p) => p.entryId)))
const penaltyNote = (id: number) =>
  penalties.value
    .filter((p) => p.entryId === id)
    .map((p) => `${codeText(p.type) ?? `${p.type}.`} ${penaltyText(p.amount)}${p.comment ? ` (${p.comment})` : ''}`)
    .join('\n')
const extra = computed(() => uncountedRounds(props.racing).filter((s) => s.races.length))

const columns = computed<Column<StandingRow>[]>(() => [
  { key: 'position', label: '#', sort: (r) => r.position, align: 'right' },
  { key: 'team', label: 'Team', sort: (r) => r.team.schoolName },
  ...(ranked.value
    ? ([
        { key: 'record', label: 'Record', sort: (r) => r.record?.wins ?? null, firstDir: 'desc', align: 'right' },
        { key: 'percent', label: 'Win %', sort: (r) => (r.record ? winShare(r.record) : null), firstDir: 'desc', align: 'right' },
      ] satisfies Column<StandingRow>[])
    : []),
])

/** Where the fleet was split, teams are ranked within their part of it, whatever their record. */
const byGroup = {
  by: (r: StandingRow) => String(r.group),
  label: (r: StandingRow, n: number) => (n > 1 && r.position ? `Places ${r.position}–${r.position + n - 1}` : `Place ${r.position}`),
  sorts: ['position'],
}
</script>

<template>
  <div class="grid items-start gap-x-6 gap-y-4 xl:grid-cols-[auto_minmax(0,1fr)]">
    <!-- As wide as the table, so long notes under it wrap instead of taking room from the grid. -->
    <div class="xl:w-min">
      <p v-if="!ranked && standings.length" class="mb-1 text-[13px] text-slate-500">No races scored yet.</p>
      <DataTable :columns="columns" :rows="standings" :row-key="(r) => r.entryId" :row-link="plain ? undefined : (r) => `/teams/${r.team.slug}`" :row-class="rowClass" :group="ranked && groups > 1 ? byGroup : undefined" fit>
        <template #cell-position="{ row }">
          <span class="font-semibold whitespace-nowrap tabular-nums">
            <PlacesMoved v-if="live" :position="row.position" :moved="changes?.moved[row.entryId]" />{{ row.position ?? '–' }}
          </span>
        </template>
        <template #cell-team="{ row }">
          <span class="flex items-center sm:pr-4 sm:whitespace-nowrap">
            <TeamLink :team="row.team" :suffix="row.entryName" :plain="plain" stack />
            <Hint v-if="row.tiebreakNote" :text="row.tiebreakNote" mark class="ml-0.5 text-navy-500">*</Hint>
          </span>
        </template>
        <template #cell-record="{ row }">
          <span class="font-semibold whitespace-nowrap tabular-nums">
            {{ row.record ? recordText(row.record) : '–' }}<Hint v-if="penalized.has(row.entryId)" :text="penaltyNote(row.entryId)" mark class="text-red-700">*</Hint>
          </span>
        </template>
        <template #cell-percent="{ row }">
          <span class="text-slate-600 tabular-nums">{{ (row.record && winPercent(row.record)) || '–' }}</span>
        </template>
        <template #empty>No teams entered yet.</template>
      </DataTable>
      <ul v-if="tiebreaks.length || penalties.length || extra.length" class="mt-1.5 max-w-lg space-y-px text-xs text-slate-500">
        <li v-for="n in tiebreaks" :key="n.entryId">
          <span class="text-slate-700">* {{ shortTeamName(standings, n.entryId) }}:</span> {{ n.tiebreakNote }}
        </li>
        <li v-for="(p, i) in penalties" :key="i">
          <span class="text-red-700">* {{ shortTeamName(standings, p.entryId) }}:</span>
          {{ p.type }}<template v-if="p.race !== 'All'"> in race {{ p.race }}</template>, {{ penaltyText(p.amount) }}<template v-if="p.comment"> ({{ p.comment }})</template>
        </li>
        <li v-for="s in extra" :key="s.name">
          {{ s.name }} ({{ s.races.length === 1 ? 'race' : 'races' }} {{ raceRanges(s.races) }}) isn't in the records: {{ s.ended ? "it wasn't finished" : 'it only decides places' }}.
        </li>
      </ul>
      <FollowedNote v-if="live" :boats="followed" />
    </div>
    <section v-if="sailed.length && !compact" class="min-w-0">
      <SectionHeading>Head to head</SectionHeading>
      <TeamRaceGrid :teams="standings" :standings="standings" :rounds="racing.rounds" :races="countedRaces(racing)" :marked="followedIds" total />
      <p class="mt-1.5 text-xs text-slate-500">Read across: each team's races won and lost against the team above. Hover or tap one to see its races. <NuxtLink to="/scoring#team-racing">How team racing works</NuxtLink></p>
    </section>
  </div>
</template>
