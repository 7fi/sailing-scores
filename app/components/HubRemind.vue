<script setup lang="ts">
import type { HubEvent, HubReminder } from '~~/shared/types/hub'
import { momentLabel, timeLabel } from '~~/shared/utils/calendar'
import { remindUnanswered } from '~/services/hub'

/** For managers: remind the people who haven't answered a practice, on their phones or by email, and who that won't reach. */
const props = defineProps<{ event: HubEvent; reminder: HubReminder }>()
const emit = defineEmits<{ sent: [] }>()
const { team } = useHub()

const { pending, errors, run } = useAction()
async function send() {
  await run(() => remindUnanswered(team.value, props.event.id))
  emit('sent')
}

const label = computed(() => {
  const { waiting, reachable } = props.reminder
  if (reachable && reachable < waiting) return `Remind ${reachable} of the ${waiting} people who haven't answered`
  return waiting === 1 ? "Remind the 1 person who hasn't answered" : `Remind the ${waiting} people who haven't answered`
})
const missed = computed(() => {
  const { noAccount, noWay, justTold } = props.reminder
  return [
    { why: 'No account yet, so tell them yourself', names: noAccount },
    { why: "Can't be reached (turned off, or no notifications on a phone and an address they haven't confirmed)", names: noWay },
    { why: 'Told about it in the last 12 hours', names: justTold },
  ].filter((m) => m.names.length)
})
const missedCount = computed(() => missed.value.reduce((n, m) => n + m.names.length, 0))
/** Why the button is off, or when the reminder goes out if that isn't soon. */
const note = computed(() => {
  const { blocked, reachable, goesOut, again } = props.reminder
  if (blocked === 'off') return "This site isn't sending notifications at the moment."
  if (blocked === 'late') return 'The practice starts before a reminder would get there.'
  if (blocked === 'often') return "That's as often as you can remind them about one practice."
  if (blocked === 'recent') return `You can remind them again after ${momentLabel(again!)}.`
  if (!reachable) return "None of them can be reminded right now."
  return goesOut.morning ? `Goes out at ${timeLabel(goesOut.time)}: nothing is sent at night.` : null
})
</script>

<template>
  <div class="text-xs text-slate-500">
    <button type="button" class="btn max-w-full !whitespace-normal text-left" :disabled="pending || !!reminder.blocked || !reminder.reachable" @click="send">{{ label }}</button>
    <p v-if="reminder.last" class="mt-0.5">
      Last reminded {{ momentLabel(reminder.last) }}{{ reminder.last.by ? ` by ${reminder.last.by}` : '' }}
      ({{ reminder.last.people }} {{ reminder.last.people === 1 ? 'person' : 'people' }}).
    </p>
    <p v-if="note" class="mt-0.5">{{ note }}</p>
    <details v-if="missedCount && !reminder.blocked" class="mt-0.5">
      <summary class="cursor-pointer">{{ missedCount }} won't get it</summary>
      <p v-for="m in missed" :key="m.why" class="mt-0.5 break-words"><span class="font-medium">{{ m.why }}:</span> {{ m.names.join(', ') }}</p>
    </details>
    <FormErrors :errors="errors" class="mt-0.5" />
  </div>
</template>
