<script setup lang="ts">
import { fleetName, raceSails, sailColor, sameInEveryDivision, type Rotation } from '~~/shared/scoring/rotation'
import type { Division } from '~~/shared/scoring/types'
import type { RegattaRotation } from '~~/shared/types/api'

/**
 * Every team's sail in every race, one table per division (one table when divisions share sails).
 * Races in a row sailed in the same boats share a column. `next` highlights each division's next race.
 */
const props = defineProps<{
  entries: RegattaRotation['entries']
  rotation: Rotation
  /** Races to show. */
  races: number
  /** The next race to sail in each division, if racing isn't over. */
  next?: Partial<Record<Division, number>> | null
  /** Whether a boat is the viewer's, to highlight its row. */
  mine?: (entryId: number, division: Division) => boolean
}>()

const entryById = computed(() => new Map(props.entries.map((e) => [e.id, e])))
const shared = computed(() => props.rotation.divisions.length > 1 && sameInEveryDivision(props.rotation))

interface RaceSet {
  first: number
  last: number
  sails: Map<number, string>
  next: boolean
  /** Which boats, where there are two fleets. */
  fleet: string | null
}
const tables = computed(() => {
  const byRace = Array.from({ length: props.races }, (_, i) => raceSails(props.rotation, i + 1))
  const all = props.rotation.divisions.map((d) => d.division)
  return (shared.value ? props.rotation.divisions.slice(0, 1) : props.rotation.divisions).map((d) => {
    const covers = shared.value ? all : [d.division]
    const sets: RaceSet[] = []
    byRace.forEach((r, i) => {
      const race = i + 1
      const sails = r.get(d.division) ?? new Map<number, string>()
      const fleet = fleetName(props.rotation, d.division, race)
      const prev = sets.at(-1)
      if (prev && prev.fleet === fleet && prev.sails.size === sails.size && [...sails].every(([id, sail]) => prev.sails.get(id) === sail)) prev.last = race
      else sets.push({ first: race, last: race, sails, next: false, fleet })
    })
    for (const s of sets) s.next = covers.some((c) => (props.next?.[c] ?? 0) >= s.first && (props.next?.[c] ?? 0) <= s.last)
    const rows = d.sails.map(({ entryId }) => ({
      entryId,
      entry: entryById.value.get(entryId),
      mine: covers.some((c) => props.mine?.(entryId, c)),
      cells: sets.map((s) => ({ sail: s.sails.get(entryId), color: sailColor(props.rotation, d.division, entryId, s.first, s.sails.get(entryId)) })),
    }))
    return { division: d.division, sets, rows }
  })
})
const setLabel = (s: RaceSet, of: RaceSet[]) => (of.length === 1 ? 'All races' : s.first === s.last ? String(s.first) : `${s.first}–${s.last}`)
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
              <th scope="col" class="sticky left-0 bg-slate-50 px-2 py-1 text-left uppercase">{{ entries.some((e) => e.sailor) ? 'Sailor' : 'Team' }}</th>
              <th
                v-for="s in d.sets"
                :key="s.first"
                scope="col"
                class="px-1.5 py-1 text-center font-medium whitespace-nowrap"
                :class="s.next ? 'bg-navy-100 text-navy-900' : ''"
                :title="d.sets.length === 1 ? undefined : `Race${s.first === s.last ? '' : 's'} ${setLabel(s, d.sets)}`"
              >
                {{ setLabel(s, d.sets) }}<span v-if="s.fleet" class="block font-semibold">{{ s.fleet }}</span>
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="r in d.rows" :key="r.entryId" :class="r.mine ? 'bg-navy-50 font-semibold' : ''">
              <td class="sticky left-0 px-2 py-0.5 whitespace-nowrap" :class="r.mine ? 'bg-navy-50' : 'bg-surface'">
                <EntryLink v-if="r.entry" :team="r.entry.team" :name="r.entry.name" :sailor="r.entry.sailor" />
              </td>
              <td
                v-for="(c, i) in r.cells"
                :key="i"
                class="px-1.5 py-0.5 text-center"
                :class="d.sets[i]!.next ? (r.mine ? 'bg-navy-100 font-semibold' : 'bg-navy-50 font-semibold') : ''"
              >
                <SailNumber :sail="c.sail" :color="c.color" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
