<script setup lang="ts">
import type { FollowedBoat, RegattaSummary, StandingRow } from '~~/shared/types/api'
import type { LiveChanges } from '~/composables/useLiveChanges'
import type { Column } from '~/types/table'
import { DIVISIONS } from '~~/shared/scoring/types'
import { pts } from '~~/shared/utils/format'

/** `plain` has no links, for a look at the standings that shouldn't lead anywhere else. `live` while it's being sailed: `changes` marks who has moved, `followed` highlights the boats of sailors the visitor follows. */
const props = withDefaults(
  defineProps<{ regatta: RegattaSummary; standings: StandingRow[]; plain?: boolean; live?: boolean; changes?: LiveChanges | null; followed?: FollowedBoat[] }>(),
  { changes: null, followed: () => [] },
)
const followedIds = computed(() => new Set(props.live ? props.followed.map((b) => b.entryId) : []))
const rowClass = (r: StandingRow) =>
  [followedIds.value.has(r.entryId) && 'bg-navy-50 font-semibold', props.live && props.changes?.moved[r.entryId] && 'fade-new'].filter(Boolean).join(' ')

const divisions = computed(() => DIVISIONS.slice(0, props.regatta.divisionCount))
const single = computed(() => props.regatta.singlehanded)
const scored = computed(() => props.standings.some((s) => s.position != null))
const notes = computed(() => props.standings.filter((s) => s.tiebreakNote))

const columns = computed<Column<StandingRow>[]>(() => [
  { key: 'position', label: '#', sort: (r) => r.position, align: 'right' },
  { key: 'team', label: single.value ? 'Sailor' : 'Team', sort: (r) => r.sailor?.name ?? r.team.schoolName },
  ...(props.regatta.divisionCount > 1
    ? divisions.value.map((d) => ({
        key: `div-${d}`,
        label: d,
        sort: (r: StandingRow) => r.divisions[d]?.points ?? null,
        align: 'right' as const,
      }))
    : []),
  { key: 'total', label: 'Total', sort: (r) => r.points, align: 'right' },
])
</script>

<template>
  <div>
    <p v-if="!scored && standings.length" class="mb-1 text-[13px] text-slate-500">
      No races scored yet.<template v-if="divisions.length > 1"> Standings appear once every division has finished a race.</template>
    </p>
    <DataTable :columns="columns" :rows="standings" :row-key="(r) => r.entryId" :row-link="plain ? undefined : (r) => (r.sailor ? `/profile/${r.sailor.slug}` : `/teams/${r.team.slug}`)" :row-class="rowClass" fit>
      <template #cell-position="{ row }">
        <span class="font-semibold whitespace-nowrap tabular-nums">
          <PlacesMoved v-if="live" :position="row.position" :moved="changes?.moved[row.entryId]" />{{ row.position ?? '–' }}
        </span>
      </template>
      <template #cell-team="{ row }">
        <span class="flex items-center sm:pr-4 sm:whitespace-nowrap">
          <EntryLink :team="row.team" :name="row.entryName" :sailor="row.sailor" :plain="plain" stack />
          <Hint v-if="row.tiebreakNote" :text="row.tiebreakNote" mark class="ml-0.5 text-navy-500">*</Hint>
        </span>
      </template>
      <template v-for="d in divisions" :key="d" #[`cell-div-${d}`]="{ row }">
        <span v-if="row.divisions[d]" class="whitespace-nowrap tabular-nums">
          {{ pts(row.divisions[d]!.points)
          }}<Hint v-if="row.divisions[d]!.penaltyPoints" :text="`Includes ${pts(row.divisions[d]!.penaltyPoints)} penalty points`" mark class="text-red-700">*</Hint>
        </span>
        <span v-else class="text-slate-400">–</span>
      </template>
      <template #cell-total="{ row }">
        <span class="font-semibold tabular-nums">{{ pts(row.points) || '–' }}</span>
      </template>
      <template #empty>{{ single ? 'Nobody' : 'No teams' }} entered yet.</template>
    </DataTable>
    <ul v-if="notes.length" class="mt-1.5 space-y-px text-xs text-slate-500">
      <li v-for="n in notes" :key="n.entryId">
        <span class="text-slate-700">* {{ entryText({ ...n, name: n.entryName }) }}:</span> {{ n.tiebreakNote }}
      </li>
      <li><NuxtLink to="/scoring#ties">How ties are broken</NuxtLink></li>
    </ul>
    <FollowedNote v-if="live" :boats="followed" :singlehanded="single" />
  </div>
</template>
