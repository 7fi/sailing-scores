<script setup lang="ts">
import type { RpRow, StandingRow, TeamRace, TeamRacing } from '~~/shared/types/api'
import { notCountedBecause, opponentOf, outcomeFor } from '~~/shared/utils/teamRacing'

/** The races two teams had, from one team's side: the result, where the boats finished, and who sailed them if `rp` is given. */
const props = withDefaults(
  defineProps<{ races: TeamRace[]; entryId: number; standings: StandingRow[]; rounds: TeamRacing['rounds']; rp?: RpRow[] }>(),
  { rp: undefined },
)

const items = computed(() =>
  props.races.map((race) => {
    const outcome = outcomeFor(race, props.entryId)
    const sides = [props.entryId, opponentOf(race, props.entryId)]
    return {
      race,
      outcome,
      round: props.rounds[race.round]!,
      sides: sides.map((id) => ({
        id,
        name: shortTeamName(props.standings, id),
        team: props.standings.find((s) => s.entryId === id)?.team,
        finish: finishText(race, id),
        crews: props.rp ? crewsIn(props.rp, id, race.number) : [],
      })),
    }
  }),
)
const year = (y: number | null) => (y ? `'${String(y).slice(2)}` : '')
</script>

<template>
  <div class="divide-y divide-slate-100">
    <div v-for="item in items" :key="item.race.number" class="py-1 first:pt-0 last:pb-0">
      <p class="text-[11px] font-semibold text-slate-500">
        Race {{ item.race.number }} · {{ item.round.name }}<span v-if="!item.round.counted" class="font-normal"> ({{ notCountedBecause(item.round) }})</span>
      </p>
      <p v-if="!item.outcome">{{ item.sides[0]!.name }} against {{ item.sides[1]!.name }}, not sailed yet</p>
      <p v-else-if="!rp" class="tabular-nums">
        <span class="font-semibold">{{ item.sides[0]!.name }}</span> {{ outcomeVerb[item.outcome] }} {{ item.sides[1]!.name }}
        <span class="text-slate-500">{{ item.sides[0]!.finish }} to {{ item.sides[1]!.finish }}</span>
      </p>
      <div v-if="rp" class="mt-0.5 grid grid-cols-2 gap-x-4">
        <div v-for="(side, i) in item.sides" :key="side.id" class="min-w-0">
          <p class="flex items-center gap-1.5">
            <TeamBurgee v-if="side.team" :slug="side.team.slug" size="xs" />
            <span class="font-semibold">{{ side.name }}</span>
          </p>
          <p v-if="item.outcome" class="tabular-nums" :class="(i === 0) === (item.outcome === 'win') ? 'text-emerald-800' : 'text-slate-500'">
            {{ item.outcome === 'tie' ? 'Tied' : (i === 0) === (item.outcome === 'win') ? 'Won' : 'Lost' }} {{ side.finish }}
          </p>
          <ul v-if="side.crews.length" class="mt-1 space-y-1 border-t border-slate-100 pt-1 text-xs leading-4">
            <li v-for="(crew, c) in side.crews" :key="c">
              <span v-for="p in crew" :key="p.sailor.slug" class="block">
                <NuxtLink :to="`/profile/${p.sailor.slug}`">{{ p.sailor.name }}</NuxtLink>
                <span class="ml-1 text-slate-400">{{ year(p.sailor.gradYear) }}</span>
              </span>
            </li>
          </ul>
          <p v-else-if="item.outcome" class="mt-1 border-t border-slate-100 pt-1 text-xs text-slate-400">No sailors entered for this race.</p>
        </div>
      </div>
      <p v-if="item.race.note" class="mt-0.5 max-w-xs text-xs text-slate-600">{{ item.race.note }}</p>
    </div>
  </div>
</template>
