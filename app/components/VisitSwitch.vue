<script setup lang="ts">
/** On the privacy page and in the settings: whether visits from this browser are counted. */
const { wanted, asksNot, want } = useVisits()
const action = useAction()
const change = async (e: Event) => {
  const box = e.target as HTMLInputElement
  await action.run(() => want(box.checked))
  box.checked = wanted.value
}
</script>

<template>
  <p v-if="asksNot" class="font-medium text-slate-900">Your browser asks sites not to track you, so your visits aren't counted.</p>
  <div v-else>
    <label class="inline-flex items-center gap-1.5 font-medium text-slate-900">
      <input type="checkbox" class="accent-navy-700" :checked="wanted" :disabled="action.pending.value" @change="change" />
      Count my visits from this browser
    </label>
    <FormErrors :errors="action.errors.value" />
  </div>
</template>
