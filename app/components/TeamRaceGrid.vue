<script setup lang="ts">
import type { RpRow, StandingRow, TeamRace, TeamRacing } from '~~/shared/types/api'
import { opponentOf, outcomeFor, recordText, sideOf, tally } from '~~/shared/utils/teamRacing'

/**
 * Teams against teams: how the team in each row did against the team in each column. For one round
 * a cell is their race ("W 1-2-5"); with `total` it's every race they had ("2–1"). Hovering
 * or tapping a cell shows the races, and who sailed them if `rp` is given.
 */
const props = withDefaults(
  defineProps<{
    /** The teams to show, in order. */
    teams: StandingRow[]
    /** Every team in the regatta, to tell a school's teams apart the same way everywhere. */
    standings: StandingRow[]
    rounds: TeamRacing['rounds']
    races: TeamRace[]
    rp?: RpRow[]
    total?: boolean
    /** Teams to highlight, by entry id. */
    marked?: Set<number>
    /** Numbers of races that are new to the reader. */
    fresh?: number[]
  }>(),
  { rp: undefined, total: false, marked: undefined, fresh: () => [] },
)

const meetings = computed(() => {
  const out = new Map<string, TeamRace[]>()
  for (const race of props.races) {
    for (const id of race.entryIds) {
      const key = `${id}:${opponentOf(race, id)}`
      out.set(key, [...(out.get(key) ?? []), race])
    }
  }
  return out
})

const rows = computed(() =>
  props.teams.map((team) => ({
    team,
    record: tally(props.races, team.entryId),
    cells: props.teams.map((opponent) => {
      const races = meetings.value.get(`${team.entryId}:${opponent.entryId}`) ?? []
      const record = tally(races, team.entryId)
      const net = record.wins - record.losses
      return {
        opponent,
        races,
        record,
        sailed: races.some((r) => r.result),
        outcome: net > 0 ? ('win' as const) : net < 0 ? ('loss' as const) : ('tie' as const),
      }
    }),
  })),
)
type Row = (typeof rows.value)[number]
type Cell = Row['cells'][number]

const { card, hovered, cardStyle, openCard, keepCard, scheduleClose, closeCard } = useHoverCard<{ row: Row; cell: Cell }>('[data-meeting], [data-meeting-card]')
</script>

<template>
  <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface" @scroll="closeCard">
    <table class="text-[13px] leading-5 tabular-nums">
      <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
        <tr>
          <th scope="col" class="sticky left-0 z-10 bg-slate-50 px-2 py-1 text-left">Team</th>
          <th v-if="!total" scope="col" class="px-2 py-1 text-center">Record</th>
          <th v-for="t in teams" :key="t.entryId" scope="col" class="px-1 py-1 text-center align-middle" :class="total ? 'min-w-9' : 'min-w-14'" :title="`${t.team.schoolName} ${t.entryName}`">
            <TeamBurgee :slug="t.team.slug" size="sm" :label="shortTeamName(standings, t.entryId)" />
            <span v-if="teamTag(standings, t.entryId)" class="ml-0.5 font-medium">{{ teamTag(standings, t.entryId) }}</span>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <tr v-for="row in rows" :key="row.team.entryId" :class="{ 'bg-navy-50': marked?.has(row.team.entryId) }">
          <th scope="row" class="sticky left-0 z-10 px-2 py-0.5 text-left whitespace-nowrap" :class="marked?.has(row.team.entryId) ? 'bg-navy-50 font-semibold' : 'bg-surface font-normal'">
            <!-- Only the burgee and number fit beside the grid on a phone. -->
            <span class="sm:hidden" :title="`${row.team.team.schoolName} ${row.team.entryName}`">
              <TeamBurgee :slug="row.team.team.slug" size="sm" :label="shortTeamName(standings, row.team.entryId)" />
              <span v-if="teamTag(standings, row.team.entryId)" class="ml-0.5 text-[11px] text-slate-500">{{ teamTag(standings, row.team.entryId) }}</span>
            </span>
            <TeamLink :team="row.team.team" :suffix="total ? teamTag(standings, row.team.entryId) : row.team.entryName" class="max-sm:hidden" />
          </th>
          <td v-if="!total" class="px-2 py-0.5 text-center font-semibold">{{ recordText(row.record) }}</td>
          <td
            v-for="cell in row.cells"
            :key="cell.opponent.entryId"
            class="border-l border-slate-100 px-1 py-0.5 text-center text-xs leading-5 whitespace-nowrap"
            :class="[
              cell.opponent.entryId === row.team.entryId ? 'bg-slate-100' : cell.sailed ? outcomeClass[cell.outcome] : 'text-faint',
              cell.races.length && 'cursor-default',
              cell.races.some((r) => fresh.includes(r.number)) && 'fade-new',
              hovered?.cell === cell && 'outline-2 -outline-offset-2 outline-navy-500',
            ]"
            :data-meeting="cell.races.length ? '' : undefined"
            @pointerenter="cell.races.length && openCard($event, { row, cell })"
            @pointerleave="scheduleClose"
          >
            <template v-if="cell.opponent.entryId === row.team.entryId" />
            <template v-else-if="cell.sailed && total">{{ recordText(cell.record) }}</template>
            <template v-else-if="cell.sailed">
              <template v-for="race in cell.races.filter((r) => r.result)" :key="race.number">
                <span class="font-semibold">{{ outcomeLetter[outcomeFor(race, row.team.entryId)!] }}</span>
                {{ race.places[sideOf(race, row.team.entryId)]
                }}<sup v-if="race.codes[sideOf(race, row.team.entryId)]" class="ml-px text-[8px] text-red-700">{{ race.codes[sideOf(race, row.team.entryId)]!.split(',')[0] }}</sup>
              </template>
            </template>
            <template v-else>·</template>
          </td>
        </tr>
      </tbody>
    </table>

    <ClientOnly>
      <Teleport to="body">
        <div v-if="hovered" ref="card" data-meeting-card role="tooltip" class="absolute z-50 w-max max-w-[min(26rem,calc(100vw-1rem))] rounded border border-slate-200 bg-surface px-2.5 py-1.5 text-[13px] leading-5 shadow-lg" :style="cardStyle" @pointerenter="keepCard" @pointerleave="scheduleClose">
          <TeamRaceCard :races="hovered.cell.races" :entry-id="hovered.row.team.entryId" :standings="standings" :rounds="rounds" :rp="rp" />
        </div>
      </Teleport>
    </ClientOnly>
  </div>
</template>
