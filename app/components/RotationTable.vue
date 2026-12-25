<script setup lang="ts">
import { sailsForRace, sameInEveryDivision, type Rotation } from '~~/shared/scoring/rotation'
import type { TeamRef } from '~~/shared/types/api'

/**
 * Every team's sail in every race, one table per division (one table when divisions share sails).
 * Columns are sets of races that use the same boats. `next` highlights the set being sailed.
 */
const props = defineProps<{
  entries: { id: number; name: string; team: TeamRef }[]
  rotation: Rotation
  /** Races to show. */
  races: number
  /** The next race to sail, if racing isn't over. */
  next?: number | null
}>()

const entryById = computed(() => new Map(props.entries.map((e) => [e.id, e])))
const tables = computed(() =>
  sameInEveryDivision(props.rotation) ? props.rotation.divisions.slice(0, 1) : props.rotation.divisions,
)
const shared = computed(() => props.rotation.divisions.length > 1 && tables.value.length === 1)

/** Sets of races sailed in the same boats: 1–2, 3–4, … */
const sets = computed(() => {
  if (props.rotation.style === 'none') return [{ first: 1, last: props.races }]
  const per = props.rotation.racesPerSet
  const out: { first: number; last: number }[] = []
  for (let first = 1; first <= props.races; first += per) out.push({ first, last: Math.min(first + per - 1, props.races) })
  return out
})
const setLabel = (s: { first: number; last: number }) =>
  props.rotation.style === 'none' ? 'All races' : s.first === s.last ? String(s.first) : `${s.first}–${s.last}`
const isNext = (s: { first: number; last: number }) => props.next != null && props.next >= s.first && props.next <= s.last

function grid(sails: Rotation['divisions'][number]['sails']) {
  const bySet = sets.value.map((s) => sailsForRace(props.rotation, sails, s.first))
  return sails.map((a) => ({ entry: entryById.value.get(a.entryId), sails: bySet.map((m) => m.get(a.entryId)) }))
}
</script>

<template>
  <div class="space-y-3">
    <section v-for="d in tables" :key="d.division">
      <SectionHeading v-if="rotation.divisions.length > 1">
        <template v-if="shared">All divisions</template>
        <template v-else>Division {{ d.division }}</template>
      </SectionHeading>
      <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
        <table class="text-[13px] leading-5 tabular-nums">
          <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500">
            <tr>
              <th scope="col" class="sticky left-0 bg-slate-50 px-2 py-1 text-left uppercase">Team</th>
              <th
                v-for="s in sets"
                :key="s.first"
                scope="col"
                class="px-1.5 py-1 text-center font-medium whitespace-nowrap"
                :class="isNext(s) ? 'bg-navy-100 text-navy-900' : ''"
                :title="rotation.style === 'none' ? undefined : `Race${s.first === s.last ? '' : 's'} ${setLabel(s)}`"
              >
                {{ setLabel(s) }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="r in grid(d.sails)" :key="r.entry?.id">
              <td class="sticky left-0 bg-surface px-2 py-0.5 whitespace-nowrap">
                <TeamLink v-if="r.entry" :team="r.entry.team" :suffix="r.entry.name" />
              </td>
              <td
                v-for="(sail, i) in r.sails"
                :key="i"
                class="px-1.5 py-0.5 text-center"
                :class="isNext(sets[i]!) ? 'bg-navy-50 font-semibold' : ''"
              >
                {{ sail }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
