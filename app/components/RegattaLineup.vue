<script setup lang="ts">
import type { HubPerson } from '~~/shared/types/hub'
import type { HubLineup } from '~~/shared/types/lineup'
import { boatsOf, RESERVE, seatPlace } from '~~/shared/utils/lineup'

/** Who sails for the team at a regatta, as it was published. Seats nobody is in are left out. */
const props = defineProps<{ lineup: HubLineup }>()
const me = useMe()

const shape = computed(() => props.lineup.shape)
const at = computed(() => new Map(props.lineup.placed.map((p) => [p.place, p.person])))
const boats = computed(() =>
  boatsOf(shape.value)
    .map(({ team, division, seats }) => ({
      team, division,
      skipper: at.value.get(seatPlace(seats[0]!)) ?? null,
      crews: seats.slice(1).flatMap((s) => at.value.get(seatPlace(s)) ?? []),
    }))
    .filter((b) => b.skipper || b.crews.length),
)
const teams = computed(() => [...Map.groupBy(boats.value, (b) => (shape.value.racing === 'singlehanded' ? 0 : b.team))].map(([team, list]) => ({ team, boats: list })))
const reserves = computed(() => props.lineup.placed.filter((p) => p.place === RESERVE).map((p) => p.person))
const isMe = (p: HubPerson) => !!p.userId && p.userId === me.value.user?.id
</script>

<template>
  <section>
    <SectionHeading>Lineup</SectionHeading>
    <div class="divide-y divide-slate-200 rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <template v-for="t in teams" :key="t.team">
        <h3 v-if="shape.teams > 1 && t.team" class="bg-slate-50 px-2 text-xs font-semibold text-slate-600">Team {{ t.team }}</h3>
        <div v-for="b in t.boats" :key="`${b.team}${b.division}`" class="flex items-baseline gap-2 px-2 py-1">
          <template v-if="shape.racing === 'team'"><span class="w-12 shrink-0 text-slate-600">Boat {{ b.division }}</span></template>
          <DivisionTag v-else-if="shape.divisions > 1" :division="b.division" class="self-center" />
          <p class="min-w-0">
            <PersonName v-if="b.skipper" :person="b.skipper" :class="{ 'font-semibold': isMe(b.skipper) }" />
            <span v-else class="text-slate-500">No skipper yet</span>
            <template v-if="b.crews.length">
              <span class="text-slate-500"> with </span>
              <template v-for="(c, i) in b.crews" :key="c.key">{{ i ? ', ' : '' }}<PersonName :person="c" :class="{ 'font-semibold': isMe(c) }" /></template>
            </template>
          </p>
        </div>
      </template>
      <p v-if="reserves.length" class="px-2 py-1">
        <span class="text-slate-600">{{ reserves.length === 1 ? 'Reserve' : 'Reserves' }}: </span>
        <template v-for="(p, i) in reserves" :key="p.key">{{ i ? ', ' : '' }}<PersonName :person="p" :class="{ 'font-semibold': isMe(p) }" /></template>
      </p>
    </div>
  </section>
</template>
