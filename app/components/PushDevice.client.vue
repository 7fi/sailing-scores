<script setup lang="ts">
/** Among the settings: notifications on the device it's open on. */
const emit = defineEmits<{ changed: [] }>()
const { state, turnOn, turnOff } = usePush()
const action = useAction()
async function toggle() {
  if (await action.run(state.value === 'on' ? turnOff : turnOn)) emit('changed')
}
</script>

<template>
  <div v-if="state !== 'checking'" class="rounded border border-slate-200 bg-surface px-2.5 py-2">
    <PushInstallSteps v-if="state === 'install'" />
    <p v-else-if="state === 'blocked'">Notifications are blocked on this device. Allow them for this site in your browser's or phone's settings, then reload this page.</p>
    <p v-else-if="state === 'unavailable'">This browser can't show notifications.</p>
    <div v-else class="flex items-center gap-3">
      <p class="min-w-0 flex-1">{{ state === 'on' ? 'This device gets notifications.' : "This device doesn't get notifications yet." }}</p>
      <button type="button" class="btn" :class="{ 'btn-primary': state !== 'on' }" :disabled="action.pending.value" @click="toggle">{{ state === 'on' ? 'Turn off' : 'Turn on' }}</button>
    </div>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </div>
</template>
