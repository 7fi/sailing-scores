<script setup lang="ts">
import { boatAhead, type Rotation } from '~~/shared/scoring/rotation'
import type { Division } from '~~/shared/scoring/types'
import type { MyBoat, RegattaRotation } from '~~/shared/types/api'

/**
 * "Your next boat: 13" for the signed-in sailor, in large text. Until they're on the record of
 * participation we don't know which boat is theirs, so it lists all their team's, by division.
 */
const props = defineProps<{
  boats: MyBoat[]
  entries: RegattaRotation['entries']
  rotation: Rotation
  /** The next race to sail in each division. */
  next: Partial<Record<Division, number>>
}>()

const several = computed(() => new Set(props.boats.map((b) => b.entryId)).size > 1)
const list = computed(() =>
  props.boats.flatMap((b) => {
    const entry = props.entries.find((e) => e.id === b.entryId)
    const divisions = b.division ? [b.division] : props.rotation.divisions.map((d) => d.division)
    return divisions.flatMap((division) => {
      const boat = entry && boatAhead(props.rotation, division, b.entryId, props.next[division] ?? 1)
      return boat ? [{ key: `${b.entryId}${division}`, entry, division, ...boat }] : []
    })
  }),
)
/** One boat that's surely theirs, or that is the only one it could be. */
const yours = computed(() => list.value.length === 1 || props.boats.every((b) => b.confirmed))
const oneDivision = computed(() => props.rotation.divisions.length === 1)
</script>

<template>
  <section v-if="list.length" class="mb-3" aria-label="Your next boat">
    <h2 v-if="!yours" class="text-base font-semibold">Your team's next boats</h2>
    <div class="flex flex-wrap items-start gap-x-8 gap-y-2">
      <div v-for="b in list" :key="b.key">
        <p class="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
          <template v-if="yours">Your next boat: </template>
          <template v-else-if="!oneDivision">{{ b.division }}: </template>
          {{ b.fleet }} <SailNumber :sail="b.sail" :color="b.color" />
        </p>
        <p class="text-[13px] text-slate-600">
          <template v-if="several">{{ b.entry.sailor?.name ?? b.entry.name }} · </template>Race {{ b.race }}{{ oneDivision ? '' : b.division }}<template v-if="b.then">, then {{ b.then.fleet }} {{ b.then.sail }} from race {{ b.then.race }}</template>
        </p>
      </div>
    </div>
  </section>
</template>
