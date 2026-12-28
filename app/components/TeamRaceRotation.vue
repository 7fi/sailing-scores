<script setup lang="ts">
import type { MyBoat, TeamRaceBoat, TeamRacing, TeamRef, TeamRotationRace } from '~~/shared/types/api'
import { sideOf } from '~~/shared/utils/teamRacing'

/**
 * Who races whom in every race of a team racing regatta, by round and flight, with the boats each team sails if
 * they're known: posted on techscore, or made here. While racing is on, the next race is highlighted, and above the table the signed-in
 * sailor's own (`mine`) comes with its boats. `?team=<entry id>` narrows it to one team.
 */
const props = defineProps<{
  entries: { id: number; name: string; team: TeamRef }[]
  rounds: TeamRacing['rounds']
  races: TeamRotationRace[]
  mine: MyBoat[]
  final: boolean
  fromTechscore: boolean
}>()

const teams = computed(() => props.entries.map((e) => ({ entryId: e.id, entryName: e.name, team: e.team })))
const { focus, focused } = useTeamFocus(teams)
const byId = computed(() => new Map(props.entries.map((e) => [e.id, e])))
const isMine = (id: number) => props.mine.some((b) => b.entryId === id)

const next = computed(() => (props.final ? null : (props.races.find((r) => !r.result) ?? null)))
const hasFlights = computed(() => props.races.some((r) => r.flight))
const hasBoats = computed(() => props.races.some((r) => r.boats?.some((side) => side.some((b) => b.sail))))
const boatClasses = computed(() => props.races.some((r) => r.boat))
const shown = computed(() => (focus.value ? props.races.filter((r) => sideOf(r, focus.value!) >= 0) : props.races))
/** Races in a row of the same round share a heading, and those in the same flight a cell. */
const sections = computed(() => {
  const out: { round: number; flights: { flight: number | null; races: TeamRotationRace[] }[] }[] = []
  for (const race of shown.value) {
    let section = out.at(-1)
    if (section?.round !== race.round) out.push((section = { round: race.round, flights: [] }))
    const flight = section.flights.at(-1)
    if (flight && flight.flight === race.flight) flight.races.push(race)
    else section.flights.push({ flight: race.flight, races: [race] })
  }
  return out
})

/** Each of the sailor's teams' next races, with the boats it sails there. */
const upcoming = computed(() =>
  props.final
    ? []
    : props.mine.flatMap(({ entryId }) => {
        const race = props.races.find((r) => !r.result && sideOf(r, entryId) >= 0)
        const entry = byId.value.get(entryId)
        if (!race || !entry) return []
        const side = sideOf(race, entryId)
        const opponent = byId.value.get(race.entryIds[side ? 0 : 1])
        const away = props.races.filter((r) => !r.result && r.number < race.number).length
        return [{ entry, race, opponent, boats: race.boats?.[side] ?? [], away }]
      }),
)
const sails = (boats: TeamRaceBoat[]) => (boats.some((b) => b.sail) ? boats : [])
</script>

<template>
  <div>
    <section v-if="upcoming.length" class="mb-3 flex flex-wrap items-start gap-x-8 gap-y-2" aria-label="Your next race">
      <div v-for="u in upcoming" :key="u.entry.id">
        <p class="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
          {{ mine.length === 1 ? 'Your' : u.entry.name }} next race: {{ u.race.number }}
        </p>
        <p class="text-[13px] text-slate-600">
          Against {{ u.opponent?.team.schoolName }} {{ u.opponent?.name }}<template v-if="sails(u.boats).length">
            in boats <template v-for="(b, i) in u.boats" :key="i">{{ i === 0 ? '' : i === u.boats.length - 1 ? ' and ' : ', ' }}<SailNumber :sail="b.sail" :color="b.color" /></template></template>
          · {{ u.away === 0 ? 'up next' : `${u.away} ${u.away === 1 ? 'race' : 'races'} before it` }}
        </p>
      </div>
    </section>
    <p class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-600">
      <TeamFocus v-model="focused" :standings="teams" />
      <span><template v-if="fromTechscore">As posted on techscore. </template><template v-if="next">Highlighted: the next race.</template></span>
    </p>
    <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5 tabular-nums">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th v-if="hasFlights" scope="col" class="px-1.5 py-1 text-right sm:px-2">Flight</th>
            <th scope="col" class="px-1.5 py-1 text-right sm:px-2">Race</th>
            <th v-if="boatClasses" scope="col" class="px-2 py-1 text-left">Boat</th>
            <th scope="col" class="px-2 py-1 text-left">Team 1</th>
            <th v-if="hasBoats" scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Boats</th>
            <th scope="col" class="px-2 py-1 text-left">Team 2</th>
            <th v-if="hasBoats" scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Boats</th>
          </tr>
        </thead>
        <tbody v-for="(s, i) in sections" :key="i" class="divide-y divide-slate-100 border-t border-slate-100 first-of-type:border-t-0">
          <tr>
            <th colspan="7" scope="colgroup" class="bg-slate-100/80 px-2 py-0.5 text-left text-[11px] font-semibold tracking-wide text-slate-500">
              {{ rounds[s.round]!.name }}
            </th>
          </tr>
          <template v-for="(f, k) in s.flights" :key="k">
            <tr v-for="(race, r) in f.races" :key="race.number" :class="race === next ? 'bg-navy-100' : ''">
              <td v-if="hasFlights && r === 0" :rowspan="f.races.length" class="border-r border-slate-100 bg-surface px-2 py-0.5 text-right align-top text-slate-500">{{ f.flight ?? '–' }}</td>
              <td class="px-2 py-0.5 text-right" :class="race === next ? 'font-semibold' : 'text-slate-500'">{{ race.number }}</td>
              <td v-if="boatClasses" class="px-2 py-0.5 whitespace-nowrap text-slate-600">{{ race.boat }}</td>
              <template v-for="(id, side) in race.entryIds" :key="id">
                <td class="px-1.5 py-0.5 sm:px-2" :class="[{ 'border-l border-slate-100': side }, isMine(id) && 'font-semibold', isMine(id) && race !== next && 'bg-navy-50']">
                  <template v-if="byId.get(id)">
                    <TeamLink :team="byId.get(id)!.team" :suffix="byId.get(id)!.name" class="max-sm:hidden" />
                    <TeamLink :team="byId.get(id)!.team" :suffix="teamTag(teams, id)" stack size="xs" class="sm:hidden" />
                  </template>
                  <!-- Under the team on phones, in a column of their own from there up. -->
                  <span v-if="sails(race.boats?.[side] ?? []).length" class="flex gap-1.5 text-xs whitespace-nowrap sm:hidden">
                    <SailNumber v-for="(b, n) in race.boats![side]" :key="n" :sail="b.sail" :color="b.color" />
                  </span>
                </td>
                <td v-if="hasBoats" class="hidden px-2 py-0.5 whitespace-nowrap sm:table-cell" :class="isMine(id) && race !== next && 'bg-navy-50'">
                  <span v-if="sails(race.boats?.[side] ?? []).length" class="inline-flex gap-2">
                    <SailNumber v-for="(b, n) in race.boats![side]" :key="n" :sail="b.sail" :color="b.color" />
                  </span>
                  <span v-else class="text-faint">–</span>
                </td>
              </template>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
