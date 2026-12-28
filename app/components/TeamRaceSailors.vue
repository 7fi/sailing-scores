<script setup lang="ts">
import type { RpRow, StandingRow, TeamRacing } from '~~/shared/types/api'
import { raceRanges } from '~~/shared/utils/format'
import { lineups } from '~~/shared/utils/sailorRegatta'
import { countedRaces, recordText, tally } from '~~/shared/utils/teamRacing'

/**
 * Who sailed for each team: every pair, under its skipper, with the races they sailed together and
 * how the team did in them. Which of the team's three boats they were in isn't shown, since pairs move between them.
 */
const props = defineProps<{ standings: StandingRow[]; racing: TeamRacing; rp: RpRow[] }>()

const teams = computed(() => {
  const counted = countedRaces(props.racing)
  return props.standings.map((standing) => {
    const mine = props.rp.filter((r) => r.entryId === standing.entryId)
    const pairs = lineups(mine, new Set()).map((l) => {
      const races = new Set(l.races)
      return {
        skippers: l.sailors.filter((s) => s.role === 'skipper'),
        crews: l.sailors.filter((s) => s.role === 'crew'),
        races: l.races,
        record: tally(counted.filter((r) => races.has(r.number)), standing.entryId),
      }
    })
    const bySkipper = Map.groupBy(pairs, (p) => p.skippers.map((s) => s.slug).join('/'))
    const total = (ps: typeof pairs) => ps.reduce((n, p) => n + p.races.length, 0)
    return {
      standing,
      skippers: [...bySkipper.values()].sort((a, b) => total(b) - total(a)).map((ps) => ps.sort((a, b) => b.races.length - a.races.length)),
    }
  })
})
const year = (y: number | null) => (y ? `'${String(y).slice(2)}` : '')
</script>

<template>
  <div>
    <p v-if="!rp.length" class="text-slate-500">No record of participation entered yet.</p>
    <template v-else>
      <ul class="columns-1 gap-2 md:columns-2 2xl:columns-3">
        <li v-for="t in teams" :key="t.standing.entryId" class="mb-2 break-inside-avoid overflow-x-auto rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <div class="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-2 py-1">
            <span class="w-5 text-right font-semibold tabular-nums">{{ t.standing.position ?? '–' }}</span>
            <TeamLink :team="t.standing.team" :suffix="t.standing.entryName" />
            <span v-if="t.standing.record" class="ml-auto font-semibold whitespace-nowrap tabular-nums">{{ recordText(t.standing.record) }}</span>
          </div>
          <p v-if="!t.skippers.length" class="px-2 py-1 text-slate-500">No sailors entered.</p>
          <table v-else class="w-full">
            <thead class="text-[11px] text-slate-500">
              <tr>
                <th scope="col" class="px-2 pt-1 text-left font-medium">Skipper</th>
                <th scope="col" class="px-2 pt-1 text-left font-medium">Crew</th>
                <th scope="col" class="px-2 pt-1 text-right font-medium">Races</th>
                <th scope="col" class="px-2 pt-1 text-right font-medium">Record</th>
              </tr>
            </thead>
            <tbody v-for="(pairs, i) in t.skippers" :key="i" class="border-t border-slate-100 first-of-type:border-t-0">
              <tr v-for="(p, k) in pairs" :key="k" class="align-top">
                <td v-if="k === 0" :rowspan="pairs.length" class="px-2 py-0.5">
                  <div v-for="s in p.skippers" :key="s.slug">
                    <NuxtLink :to="`/profile/${s.slug}`">{{ s.name }}</NuxtLink>
                    <span class="ml-1 text-xs text-slate-400">{{ year(s.gradYear) }}</span>
                  </div>
                  <span v-if="!p.skippers.length" class="text-faint">–</span>
                </td>
                <td class="px-2 py-0.5">
                  <div v-for="s in p.crews" :key="s.slug">
                    <NuxtLink :to="`/profile/${s.slug}`">{{ s.name }}</NuxtLink>
                    <span class="ml-1 text-xs text-slate-400">{{ year(s.gradYear) }}</span>
                  </div>
                  <span v-if="!p.crews.length" class="text-faint">–</span>
                </td>
                <td class="px-2 py-0.5 text-right text-slate-600 tabular-nums"><Hint :text="`${p.races.length === 1 ? 'Race' : 'Races'} ${raceRanges(p.races)}`">{{ p.races.length }}</Hint></td>
                <td class="px-2 py-0.5 text-right whitespace-nowrap text-slate-600 tabular-nums">{{ recordText(p.record) }}</td>
              </tr>
            </tbody>
          </table>
        </li>
      </ul>
      <p class="mt-1 text-xs text-slate-500">
        Races each pair sailed together, and the team's record in them<template v-if="racing.rounds.some((r) => !r.counted)"> without {{ racing.rounds.some((r) => r.ended && !r.counted) ? "rounds that don't count" : 'sail-offs' }}</template>.
      </p>
    </template>
  </div>
</template>
