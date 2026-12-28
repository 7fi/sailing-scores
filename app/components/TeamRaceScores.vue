<script setup lang="ts">
import type { FollowedBoat, RpRow, StandingRow, TeamRace, TeamRacing } from '~~/shared/types/api'
import type { LiveChanges } from '~/composables/useLiveChanges'
import { raceRanges } from '~~/shared/utils/format'
import { notCountedBecause } from '~~/shared/utils/teamRacing'

/**
 * Every race of a team racing regatta: by default a grid of team against team for each round, or
 * with `?view=races` a list in sailing order, which `?team=<entry id>` narrows to one team's. While it's being
 * sailed (`live`), races new to the reader are marked, and teams the visitor follows someone on are highlighted.
 */
const props = withDefaults(
  defineProps<{ standings: StandingRow[]; racing: TeamRacing; rp: RpRow[]; live?: boolean; changes?: LiveChanges | null; followed?: FollowedBoat[] }>(),
  { changes: null, followed: () => [] },
)
const marked = computed(() => new Set(props.live ? props.followed.map((b) => b.entryId) : []))
const fresh = computed(() => (props.live && props.changes?.races['']) || [])

const route = useRoute()
const view = computed(() => (route.query.view === 'races' ? 'races' : 'rounds'))
const views = [
  { value: 'rounds', label: 'By round' },
  { value: 'races', label: 'Race by race' },
] as const
const { focus, focused } = useTeamFocus(() => props.standings)

/**
 * A grid for each round. Rounds between two teams (a final, or a quarterfinal sailed one race at a
 * time) would each be a grid of one cell, so those in a row are one list instead.
 */
const sections = computed(() => {
  const out: { key: number; title: string; aside: string | null; teams: StandingRow[] | null; races: TeamRace[] }[] = []
  props.racing.rounds.forEach((round, i) => {
    const races = props.racing.races.filter((r) => r.round === i)
    if (!races.length) return
    const teams = props.standings.filter((s) => races.some((r) => r.entryIds.includes(s.entryId)))
    const last = out.at(-1)
    if (teams.length > 2) out.push({ key: i, title: round.name, aside: notCountedBecause(round), teams, races })
    else if (last && !last.teams) last.races.push(...races)
    else out.push({ key: i, title: '', aside: null, teams: null, races: [...races] })
  })
  return out
})
const listed = computed(() => (focus.value ? props.racing.races.filter((r) => r.entryIds.includes(focus.value!)) : props.racing.races))
</script>

<template>
  <div>
    <p v-if="!racing.races.some((r) => r.result)" class="text-slate-500">No races sailed yet.</p>
    <template v-else>
      <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <nav class="inline-flex overflow-hidden rounded border border-slate-300 text-[13px]" aria-label="View">
          <NuxtLink
            v-for="v in views"
            :key="v.value"
            :to="{ query: { ...route.query, view: v.value === 'races' ? 'races' : undefined } }"
            replace
            class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline"
            :class="v.value === view ? 'bg-brand !text-white' : 'bg-surface text-slate-700 hover:bg-slate-50'"
            :aria-current="v.value === view ? 'true' : undefined"
            >{{ v.label }}</NuxtLink
          >
        </nav>
        <TeamFocus v-if="view === 'races'" v-model="focused" :standings="standings" />
      </div>

      <TeamRaceList v-if="view === 'races'" :races="listed" :standings="standings" :rounds="racing.rounds" :rp="rp" :focus="focus" :marked="marked" :fresh="fresh" />
      <div v-else class="space-y-4">
        <section v-for="s in sections" :key="s.key">
          <template v-if="s.teams">
            <SectionHeading>
              {{ s.title }}
              <span class="font-normal normal-case">
                {{ s.races.length === 1 ? 'Race' : 'Races' }} {{ raceRanges(s.races.map((r) => r.number)) }}<template v-if="s.aside"> · {{ s.aside }}</template>
              </span>
            </SectionHeading>
            <TeamRaceGrid :teams="s.teams" :standings="standings" :rounds="racing.rounds" :races="s.races" :rp="rp" :marked="marked" :fresh="fresh" />
          </template>
          <TeamRaceList v-else :races="s.races" :standings="standings" :rounds="racing.rounds" :rp="rp" :marked="marked" :fresh="fresh" />
        </section>
      </div>
      <p class="mt-1.5 text-xs text-slate-500">
        W 1-2-5 means the team's three boats finished 1st, 2nd and 5th, and it won. Hover or tap a race to see who sailed it.
        <NuxtLink to="/scoring#team-racing">How team racing works</NuxtLink>
      </p>
      <FollowedNote v-if="live" :boats="followed" />

      <section v-if="racing.penalties.length" class="mt-4 max-w-2xl">
        <SectionHeading>Penalties</SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="(p, i) in racing.penalties" :key="i" class="px-2 py-1">
            <span class="font-medium">{{ shortTeamName(standings, p.entryId) }}</span>
            <span class="text-slate-600">
              · {{ p.race === 'All' ? 'Whole regatta' : `Race ${p.race}` }} · <span class="font-medium text-red-700">{{ p.type }}</span> · {{ penaltyText(p.amount) }}
            </span>
            <span v-if="p.comment" class="block text-xs text-slate-500">{{ p.comment }}</span>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
