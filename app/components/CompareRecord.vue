<script setup lang="ts">
import type { HeadToHead } from '~~/shared/types/api'

/** How often each of two sailors was ahead of the other in one kind of racing, and how each did in those races. */
const props = defineProps<{ record: HeadToHead; names: { a: string; b: string } }>()
const team = computed(() => props.record.kind === 'team')
const sides = computed(() =>
  (['a', 'b'] as const).map((who) => {
    const t = props.record.tallies[who]
    return {
      who,
      name: props.names[who],
      count: props.record[who],
      how: t && !team.value ? `Beat ${percent(t.share)} of the boats, average place ${t.place!.toFixed(1)}` : '',
    }
  }),
)
const notes = computed(() =>
  [
    props.record.even && (team.value ? `${props.record.even} tied` : `${props.record.even} where neither finished`),
    props.record.leftOut && `${props.record.leftOut} more not counted, because one of them didn't start or was given redress`,
  ].filter(Boolean),
)
</script>

<template>
  <div class="px-2.5 py-2">
    <p class="text-xs text-slate-500">{{ racingKinds[record.kind] }}, {{ racesText(record.races) }}{{ team ? ' on opposite teams' : '' }}</p>
    <div class="mt-0.5 flex items-center gap-2.5">
      <span class="text-lg leading-6 font-semibold tabular-nums">{{ record.a }}</span>
      <span class="flex h-2.5 min-w-0 flex-1 gap-0.5" aria-hidden="true">
        <span v-if="record.a" class="rounded-l" :style="{ flex: record.a, background: compareColors.a }" />
        <span v-if="record.even" class="bg-slate-300" :style="{ flex: record.even }" />
        <span v-if="record.b" class="rounded-r" :style="{ flex: record.b, background: compareColors.b }" />
      </span>
      <span class="text-lg leading-6 font-semibold tabular-nums">{{ record.b }}</span>
    </div>
    <div class="mt-0.5 grid grid-cols-2 gap-3 text-[13px] leading-5">
      <p v-for="s in sides" :key="s.who" :class="{ 'text-right': s.who === 'b' }">
        <span class="font-medium">{{ s.name }}</span> {{ team ? 'won' : 'ahead in' }} {{ s.count }}
        <span v-if="s.how" class="block text-xs text-slate-500">{{ s.how }}</span>
      </p>
    </div>
    <p v-if="notes.length" class="mt-0.5 text-xs text-slate-500">{{ notes.join('. ') }}.</p>
  </div>
</template>
