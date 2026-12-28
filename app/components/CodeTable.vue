<script setup lang="ts">
import type { CodeMeaning } from '~~/shared/scoring/codes'

/** Codes and what they mean, each with an id of its own to link to. `score` adds a column for what it scores. */
defineProps<{ codes: { id: string; code: string; meaning: CodeMeaning; score?: string }[]; score?: boolean }>()
</script>

<template>
  <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
    <table class="text-[13px] leading-5">
      <thead class="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th scope="col" class="px-2 py-1">Code</th>
          <th scope="col" class="px-2 py-1">What it means</th>
          <th v-if="score" scope="col" class="px-2 py-1">Scores</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <tr v-for="c in codes" :id="c.id" :key="c.id" class="scroll-mt-14 align-top target:bg-navy-50">
          <th scope="row" class="px-2 py-1 text-left font-semibold"><a :href="`#${c.id}`" class="!text-slate-900">{{ c.code }}</a></th>
          <td class="px-2 py-1"><span class="font-medium text-slate-900">{{ c.meaning.stands }}.</span> {{ c.meaning.text }}</td>
          <td v-if="score" class="min-w-24 px-2 py-1">{{ c.score }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
