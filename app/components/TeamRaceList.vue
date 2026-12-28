<script setup lang="ts">
import type { RpRow, StandingRow, TeamRace, TeamRacing } from '~~/shared/types/api'
import { notCountedBecause, opponentOf, outcomeFor } from '~~/shared/utils/teamRacing'

/**
 * Races one to a line: the two teams, where their boats finished and who won. With `focus` they're all
 * one team's, so it's left out: whether it won, how it finished and against whom. Hovering or tapping a line shows who sailed.
 */
const props = withDefaults(
  defineProps<{
    races: TeamRace[]
    standings: StandingRow[]
    rounds: TeamRacing['rounds']
    rp?: RpRow[]
    /** An entry id. */
    focus?: number | null
    /** Teams to highlight, by entry id. */
    marked?: Set<number>
    /** Numbers of races that are new to the reader. */
    fresh?: number[]
  }>(),
  { rp: undefined, focus: null, marked: undefined, fresh: () => [] },
)

const byId = computed(() => new Map(props.standings.map((s) => [s.entryId, s])))
/** A final sailed over several races can be a round for each: "Finals", "Finals Race 2". Here they're one. */
const roundName = (i: number) => props.rounds[i]!.name.replace(/ race \d+$/i, '')
/** Races in a row of the same round share a heading. */
const sections = computed(() => {
  const out: { name: string; aside: string | null; lines: { race: TeamRace; sides: { id: number; entry: StandingRow | undefined; outcome: ReturnType<typeof outcomeFor>; finish: string }[] }[] }[] = []
  for (const race of props.races) {
    const ids = props.focus ? [props.focus, opponentOf(race, props.focus)] : race.entryIds
    const line = { race, sides: ids.map((id) => ({ id, entry: byId.value.get(id), outcome: outcomeFor(race, id), finish: finishText(race, id) })) }
    const [name, aside] = [roundName(race.round), notCountedBecause(props.rounds[race.round]!)]
    const last = out.at(-1)
    if (last?.name === name && last.aside === aside) last.lines.push(line)
    else out.push({ name, aside, lines: [line] })
  }
  return out
})

const { card, hovered, cardStyle, openCard, keepCard, scheduleClose, closeCard, focusCard, blurCard } = useHoverCard<{ race: TeamRace }>('[data-team-race], [data-team-race-card]')
</script>

<template>
  <div class="relative w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface" @scroll="closeCard">
    <table class="text-[13px] leading-5 tabular-nums">
      <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th scope="col" class="px-2 py-1 text-right">#</th>
          <template v-if="focus">
            <th scope="col" class="px-2 py-1 text-left" colspan="2">Result</th>
            <th scope="col" class="px-2 py-1 text-left" colspan="2">Opponent</th>
          </template>
          <template v-else>
            <th scope="col" class="px-2 py-1 text-left" colspan="2">Team 1</th>
            <th scope="col" class="px-2 py-1 text-left" colspan="2">Team 2</th>
          </template>
        </tr>
      </thead>
      <tbody v-for="(section, i) in sections" :key="i" class="divide-y divide-slate-100 border-t border-slate-100 first-of-type:border-t-0">
        <tr>
          <th colspan="5" scope="colgroup" class="bg-slate-100/80 px-2 py-0.5 text-left text-[11px] font-semibold tracking-wide text-slate-500">
            {{ section.name }}<span v-if="section.aside" class="font-normal"> · {{ section.aside }}</span>
          </th>
        </tr>
        <tr
          v-for="line in section.lines"
          :key="line.race.number"
          class="cursor-default hover:bg-navy-50/60"
          :class="{ 'fade-new': fresh.includes(line.race.number) }"
          data-team-race
          @pointerenter="openCard($event, { race: line.race })"
          @pointerleave="scheduleClose"
        >
          <td class="px-1.5 py-0.5 text-right text-slate-500 sm:px-2">{{ line.race.number }}<button v-if="line.race.note" type="button" class="cursor-default" @focus="focusCard($event, { race: line.race })" @blur="blurCard"><sup>*</sup><span class="sr-only">{{ line.race.note }}</span></button></td>
          <template v-for="(side, s) in line.sides" :key="side.id">
            <td class="px-1.5 py-0.5 sm:px-2" :class="{ 'border-l border-slate-100': s, 'bg-navy-50': marked?.has(side.id) && side.id !== focus }">
              <span v-if="side.id === focus && side.outcome" class="inline-block w-5 rounded-sm text-center text-xs font-semibold" :class="outcomeClass[side.outcome]">{{ outcomeLetter[side.outcome] }}</span>
              <template v-else-if="side.id !== focus && side.entry">
                <TeamLink :team="side.entry.team" :suffix="side.entry.entryName" class="max-sm:hidden" :class="{ 'font-semibold': side.outcome === 'win' }" />
                <!-- On a phone just what tells the school's teams apart. -->
                <TeamLink :team="side.entry.team" :suffix="teamTag(standings, side.id)" stack size="xs" class="sm:hidden" :class="{ 'font-semibold': side.outcome === 'win' }" />
              </template>
            </td>
            <td class="px-1.5 py-0.5 text-right whitespace-nowrap sm:px-2" :class="side.outcome === 'win' ? 'font-semibold' : 'text-slate-500'">
              <template v-if="side.outcome">{{ side.finish || '–' }}</template>
              <span v-else class="text-faint">–</span>
            </td>
          </template>
        </tr>
      </tbody>
    </table>

    <ClientOnly>
      <Teleport to="body">
        <div v-if="hovered" ref="card" data-team-race-card role="tooltip" class="absolute z-50 w-max max-w-[min(26rem,calc(100vw-1rem))] rounded border border-slate-200 bg-surface px-2.5 py-1.5 text-[13px] leading-5 shadow-lg" :style="cardStyle" @pointerenter="keepCard" @pointerleave="scheduleClose">
          <TeamRaceCard :races="[hovered.race]" :entry-id="focus ?? hovered.race.entryIds[0]" :standings="standings" :rounds="rounds" :rp="rp" />
        </div>
      </Teleport>
    </ClientOnly>
  </div>
</template>
