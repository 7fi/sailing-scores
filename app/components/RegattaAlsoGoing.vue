<script setup lang="ts">
import type { HubEventDetails } from '~~/shared/types/hub'
import type { LineupPlan } from '~/composables/useLineupPlan'
import { setOnRoster } from '~/services/hub'

/** Whoever goes to a regatta without a place in its lineup, such as coaches and drivers, for the team's managers to change. */
const props = defineProps<{ event: HubEventDetails; plan: LineupPlan }>()
const emit = defineEmits<{ refresh: [] }>()
const { data: hub, team } = useHub()

/** Those in the published lineup are on the roster, but come off with that. */
const sailing = computed(() => new Set([...(props.event.lineup?.placed ?? []), ...props.plan.placed].map((p) => p.person.key)))
const people = computed(() => props.event.roster.filter((p) => !sailing.value.has(p.key)))
const others = computed(() => {
  const going = new Set([...sailing.value, ...people.value.map((p) => p.key)])
  // Managers first: that's mostly who else goes.
  return hub.value.people
    .filter((p) => !going.has(p.key))
    .sort((a, b) => Number(!!b.role) - Number(!!a.role))
    .map((p) => ({ value: p.key, label: p.name, detail: String(p.role ?? p.gradYear ?? '') }))
})
const { pending, errors, run } = useAction()
async function set(person: string, on: boolean) {
  await run(() => setOnRoster(team.value, props.event.id, { person, on }))
  emit('refresh')
}
</script>

<template>
  <section>
    <SectionHeading>Also going <span v-if="people.length" class="font-normal normal-case">{{ people.length }}</span></SectionHeading>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-slate-200 bg-surface px-2 py-1.5 text-[13px] leading-5">
      <span v-for="p in people" :key="p.key" class="inline-flex items-baseline gap-1">
        {{ p.name }}<span v-if="p.role" class="text-xs text-slate-500">{{ p.role }}</span>
        <button type="button" class="px-1 text-slate-400 hover:text-red-700" :disabled="pending" :aria-label="`Take ${p.name} off the roster`" @click="set(p.key, false)">×</button>
      </span>
      <SearchSelect class="w-56" :items="others" reset-on-pick label="Add someone who's going" placeholder="Add a coach, driver…" @pick="(p) => set(p.value, true)" />
    </div>
    <FormErrors :errors="errors" class="mt-1" />
  </section>
</template>
