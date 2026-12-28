<script setup lang="ts">
import type { HubEventDetails, HubPerson } from '~~/shared/types/hub'
import type { LineupPlan } from '~/composables/useLineupPlan'
import { eventDates, timeLabel } from '~~/shared/utils/calendar'
import { nameList } from '~/utils/teamRacing'

/**
 * Whether the team sees what its managers planned for a regatta, and the button that shows it to them. Before the first time
 * that's everything on the page; afterwards only changes to the lineup wait for it.
 */
const props = defineProps<{ event: HubEventDetails; plan: LineupPlan }>()
const emit = defineEmits<{ published: [] }>()
const me = useMe()

const published = computed(() => props.plan.draft?.published ?? null)
const when = computed(() => published.value && `${eventDates({ startDate: published.value.date, endDate: published.value.date })}, ${timeLabel(published.value.time)}${published.value.by ? ` by ${published.value.by}` : ''}`)
/** There's something the team would see. */
const ready = computed(() => {
  const e = props.event
  return props.plan.placed.length > 0 || e.everyone || e.roster.length > 0 || e.rides.cars.length > 0 || !!(e.startTime || e.location || e.notes)
})
const waits = computed(() => props.event.planning || props.plan.changed)

/** Who it's news for, by whether they can be told here. */
const news = computed(() => {
  const roster = props.event.planning ? props.event.roster : []
  const people = [...new Map([...Object.values(props.plan.changes).flat(), ...roster].map((p) => [p.key, p])).values()].filter((p) => p.userId !== me.value.user?.id)
  return { emailed: people.filter((p) => p.userId), others: people.filter((p) => !p.userId) }
})
/** Names while there are few enough to read. */
const who = (people: HubPerson[]) => (people.length > 6 ? `${people.length} people` : nameList(people.map((p) => p.name)))

const label = computed(() => {
  if (props.event.planning) return 'Publish to the team'
  if (!published.value) return 'Publish the lineup'
  return props.plan.placed.length ? 'Publish the changes' : 'Take the lineup down'
})
async function publish() {
  if (await props.plan.publish()) emit('published')
}
</script>

<template>
  <section v-if="plan.draft && waits" class="rounded border border-slate-300 bg-surface px-2 py-1.5 text-[13px] leading-5" aria-label="Publishing">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <p class="min-w-60 flex-1">
        <template v-if="event.planning">
          <span class="font-semibold">Not published.</span> Only the team's managers see the lineup, roster, cars, notes and chat here.
        </template>
        <template v-else-if="!published"><span class="font-semibold">The lineup isn't published.</span> Only the team's managers see it.</template>
        <template v-else><span class="font-semibold">The lineup has changes that aren't published.</span> The team still sees the one from {{ when }}.</template>
      </p>
      <button type="button" class="btn btn-primary max-sm:h-9" :disabled="!ready || plan.publishing || plan.saving" @click="publish">{{ label }}</button>
    </div>
    <p v-if="ready && (news.emailed.length || news.others.length)" class="text-xs text-slate-600">
      <template v-if="plan.draft.emails && news.emailed.length">Publishing emails {{ who(news.emailed) }}, unless they've turned that off.{{ ' ' }}</template>
      <template v-if="news.others.length">{{ who(news.others) }} {{ news.others.length === 1 ? 'has' : 'have' }} no account here, so tell them yourself.</template>
    </p>
    <FormErrors :errors="plan.publishErrors" class="mt-1" />
  </section>
  <p v-else-if="published" class="text-xs text-slate-600">Published {{ when }}. Changes to the lineup wait until you publish them, and everything else shows right away.</p>
</template>
