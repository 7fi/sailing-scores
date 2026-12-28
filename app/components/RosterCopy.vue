<script setup lang="ts">
import type { ManageRoster } from '~~/shared/types/api'

/** Fill an empty roster from the last one. People who have graduated or moved are listed, and not ticked. */
const props = defineProps<{ previous: NonNullable<ManageRoster['previous']>; pending: boolean }>()
const emit = defineEmits<{ add: [sailorIds: number[]] }>()

const stays = (s: { left: boolean; movedTo: string | null }) => !s.left && !s.movedTo
const start = () => props.previous.sailors.filter(stays).map((s) => s.id)
const picked = ref(start())
watch(() => props.previous, () => (picked.value = start()))
</script>

<template>
  <form @submit.prevent="emit('add', picked)">
    <SectionHeading>
      Copy the {{ previous.season.name }} roster <span class="font-normal normal-case">untick anyone who isn't coming back</span>
    </SectionHeading>
    <ul class="gap-x-4 rounded border border-slate-200 bg-surface py-0.5 text-[13px] leading-5 sm:columns-2 xl:columns-3">
      <li v-for="s in previous.sailors" :key="s.id" class="break-inside-avoid">
        <label class="flex items-center gap-1.5 px-2 py-1 hover:bg-slate-50 sm:py-0.5" :class="{ 'text-slate-500': !picked.includes(s.id) }">
          <input v-model="picked" type="checkbox" :value="s.id" />
          <span class="min-w-0">{{ s.name }} <span class="text-xs text-slate-500">{{ s.gradYear }}</span></span>
          <span v-if="s.movedTo || s.left" class="ml-auto shrink-0 text-xs text-slate-500">{{ s.movedTo ? `now ${s.movedTo}` : 'graduated' }}</span>
        </label>
      </li>
    </ul>
    <button type="submit" class="btn btn-primary mt-1.5" :disabled="!picked.length || pending">Add {{ picked.length || '' }} to the roster</button>
  </form>
</template>
