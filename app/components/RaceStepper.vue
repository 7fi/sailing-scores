<script setup lang="ts">
/** The race being scored, on a phone: one back, one on, or any of them from the list. */
const props = defineProps<{ races: { value: string; label: string }[] }>()
const race = defineModel<string>({ required: true })
const at = computed(() => props.races.findIndex((r) => r.value === race.value))
const STEP = 'h-11 w-12 shrink-0 touch-manipulation rounded border border-slate-300 bg-surface text-xl leading-none text-slate-700 disabled:opacity-40'
</script>

<template>
  <div class="flex gap-1.5">
    <button type="button" :class="STEP" :disabled="at <= 0" aria-label="Race before" @click="race = races[at - 1]!.value">‹</button>
    <select v-model="race" class="input h-11 min-w-0 flex-1 text-base font-semibold" aria-label="Race">
      <option v-for="r in races" :key="r.value" :value="r.value">{{ r.label }}</option>
    </select>
    <button type="button" :class="STEP" :disabled="at === races.length - 1" aria-label="Next race" @click="race = races[at + 1]!.value">›</button>
  </div>
</template>
