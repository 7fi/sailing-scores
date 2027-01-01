<script setup lang="ts">
import { SAIL_COLORS } from '~~/shared/utils/sailColors'

/** Picks the color of some sails, with a swatch of it. Empty for none. */
defineProps<{ label: string }>()
const color = defineModel<string>({ required: true })
const known = Object.values(SAIL_COLORS)
</script>

<template>
  <select v-model="color" class="input" :aria-label="label">
    <option value="">No color</option>
    <option v-for="(hex, name) in SAIL_COLORS" :key="hex" :value="hex">{{ name }}</option>
    <option v-if="color && !known.includes(color)" :value="color">Other</option>
  </select>
  <span v-if="color" class="size-3 rounded-xs border border-slate-400/50" :style="{ background: color }" aria-hidden="true" />
</template>
