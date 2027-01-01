<script setup lang="ts">
import type { HubEvent, RsvpAnswer } from '~~/shared/types/hub'
import { RSVP_ANSWERS } from '~~/shared/validation/constants'
import { setRsvp } from '~/services/hub'
import { rsvpAnswers } from '~/utils/labels'

/**
 * Your answer to "are you going?": buttons, or a menu that fits in a table row. Outside the hub, `team` says whose event
 * it is, and the buttons stand alone. `bare` leaves out the words in the hub too, where it's plain what they're for.
 */
const props = defineProps<{ event: HubEvent; menu?: boolean; bare?: boolean; team?: string }>()
const emit = defineEmits<{ saved: [] }>()
const hub = props.team ? null : useHub()

// The choice shows at once. Changing it again while it saves sends the last one.
const mine = ref(props.event.answer)
const { errors, run } = useAction()
let saving = false
watch(
  () => props.event,
  (e) => {
    if (!saving) mine.value = e.answer
  },
)
async function choose(answer: RsvpAnswer) {
  mine.value = answer
  if (saving) return
  saving = true
  const saved = await run(async () => {
    let sent: RsvpAnswer
    do await setRsvp(props.team ?? hub!.team.value, props.event.id, (sent = mine.value!))
    while (mine.value !== sent)
  })
  saving = false
  if (saved) emit('saved')
  else mine.value = props.event.answer
}
</script>

<template>
  <div>
    <select
      v-if="menu"
      :value="mine ?? ''"
      :aria-label="`Are you going to ${event.title}?`"
      class="input"
      :class="{ 'border-amber-500 bg-amber-50 font-medium': !mine }"
      @change="(e) => choose((e.target as HTMLSelectElement).value as RsvpAnswer)"
    >
      <option v-if="!mine" value="" disabled>Going?</option>
      <option v-for="a in RSVP_ANSWERS" :key="a" :value="a">{{ rsvpAnswers[a] }}</option>
    </select>
    <div v-else class="flex flex-wrap items-center gap-x-2 gap-y-1 text-ui" role="group" :aria-label="`Are you going to ${event.title}?`">
      <span v-if="!team && !bare" class="font-medium">Are you going?</span>
      <!-- In the hub on phones, as wide as the screen. -->
      <span class="inline-flex overflow-hidden rounded border" :class="[mine ? 'border-slate-300' : 'border-amber-500', { 'max-md:w-full': !team }]">
        <button
          v-for="a in RSVP_ANSWERS"
          :key="a"
          type="button"
          class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0"
          :class="[team ? '' : 'max-md:h-10 max-md:flex-1', mine === a ? 'bg-brand text-white' : 'bg-surface text-slate-700 hover:bg-slate-50']"
          :aria-pressed="mine === a"
          @click="choose(a)"
        >
          {{ rsvpAnswers[a] }}
        </button>
      </span>
      <span v-if="!mine && !team && !bare" class="text-amber-700">Your team needs an answer.</span>
    </div>
    <FormErrors :errors="errors" />
  </div>
</template>
