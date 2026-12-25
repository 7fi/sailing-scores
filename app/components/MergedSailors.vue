<script setup lang="ts">
import type { MergedSailor } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { undoMerge } from '~/services/admin'

/** Merges made so far, each with an undo. */
defineProps<{ merges: MergedSailor[] }>()
const emit = defineEmits<{ undone: [] }>()

const action = useAction()
async function undo(m: MergedSailor) {
  if (!confirm(`Split ${m.name} (${m.slug}) off again? Each record gets its own regattas, followers and account back.`)) return
  if (await action.run(() => undoMerge(m.id))) emit('undone')
}
</script>

<template>
  <section>
    <FormErrors :errors="action.errors.value" class="mb-2" />
    <p v-if="!merges.length" class="text-[13px] text-slate-500">None yet.</p>
    <div v-else class="w-fit relative max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Sailor</th>
            <th scope="col" class="px-2 py-1 text-left">Team</th>
            <th scope="col" class="px-2 py-1 text-left">Merged profile</th>
            <th scope="col" class="px-2 py-1 text-left">Its team</th>
            <th scope="col" class="px-2 py-1 text-left">Merged</th>
            <th scope="col" class="px-2 py-1"><span class="sr-only">Undo</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="m in merges" :key="m.id">
            <td class="px-2 py-1 whitespace-nowrap">
              <NuxtLink :to="`/profile/${m.into.slug}`" class="font-medium">{{ m.into.name }}</NuxtLink>
              <span v-if="m.into.gradYear" class="ml-1 text-xs text-slate-400">{{ m.into.gradYear }}</span>
            </td>
            <td class="px-2 py-1 whitespace-nowrap">
              <TeamLink v-if="m.into.team" :team="m.into.team" size="xs" />
              <span v-else class="text-slate-400">–</span>
            </td>
            <td class="px-2 py-1 whitespace-nowrap">
              {{ m.slug }} <span v-if="m.gradYear" class="ml-1 text-xs text-slate-400">{{ m.gradYear }}</span>
            </td>
            <td class="px-2 py-1 whitespace-nowrap">
              <TeamLink v-if="m.team" :team="m.team" size="xs" />
              <span v-else class="text-slate-400">–</span>
            </td>
            <td class="px-2 py-1 whitespace-nowrap text-slate-600">
              {{ dateRange(m.mergedAt.slice(0, 10), m.mergedAt.slice(0, 10), true) }} · {{ m.mergedBy ?? 'command line' }}
            </td>
            <td class="px-2 py-1">
              <button type="button" class="btn" :disabled="action.pending.value" @click="undo(m)">Undo</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
