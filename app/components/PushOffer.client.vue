<script setup lang="ts">
/** At the top of the hub, until they're on or the user says not now: offers notifications on this device. */
const emit = defineEmits<{ on: [] }>()
const { state, turnOn } = usePush()
const KEY = 'push-not-now'
const later = ref(true)
onMounted(() => {
  try {
    later.value = localStorage.getItem(KEY) === '1'
  } catch {
    // Private mode, where there are no notifications either.
  }
})
function notNow() {
  later.value = true
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // It's offered again next time.
  }
}
const action = useAction()
async function start() {
  if ((await action.run(turnOn)) && state.value === 'on') emit('on')
}
</script>

<template>
  <section v-if="!later && (state === 'off' || state === 'install')" aria-label="Notifications" class="rounded border border-slate-200 bg-surface px-2.5 py-1.5 text-ui">
    <PushInstallSteps v-if="state === 'install'" />
    <p v-else>Get a notification on this device about messages, practices to answer and lineups. You choose which.</p>
    <div class="mt-1.5 flex gap-1.5">
      <button v-if="state === 'off'" type="button" class="btn btn-primary" :disabled="action.pending.value" @click="start">Turn on</button>
      <button type="button" class="btn" @click="notNow">Not now</button>
      <p class="sr-only">You can turn them on later under Notifications in the menu.</p>
    </div>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </section>
</template>
