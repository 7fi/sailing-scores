<script setup lang="ts">
import type { Feedback } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { FEEDBACK_SHORT } from '~~/shared/utils/feedback'
import { deleteFeedback, setFeedbackDone, useFeedback } from '~/services/feedback'

/** What people wrote from the contact page: those waiting, oldest first, and with `?show=done` the latest that are done. */
definePageMeta({ middleware: 'admin' })
useSeoMeta({ title: 'Feedback · Admin' })

const route = useRoute()
const site = useRuntimeConfig().public.siteName
const done = computed(() => route.query.show === 'done')
const choices = computed(() => [
  { label: 'Open', query: { show: undefined }, picked: !done.value },
  { label: 'Done', query: { show: 'done' }, picked: done.value },
])
const { data: messages, refresh } = await useFeedback(done)

const action = useAction()
async function change(fn: () => Promise<unknown>) {
  await action.run(fn)
  await Promise.all([refresh(), refreshMe()])
}
function erase(f: Feedback) {
  if (confirm('Delete this message for good?')) change(() => deleteFeedback(f.id))
}

const day = (iso: string) => dateRange(iso.slice(0, 10), iso.slice(0, 10), true)
const reply = (f: Feedback) => `mailto:${encodeURIComponent(f.email!).replace('%40', '@')}?subject=${encodeURIComponent(`Your message to ${site}`)}`
</script>

<template>
  <div>
    <AdminTabs />
    <ToggleLinks class="mb-2" label="Which messages" :choices="choices" />
    <ul v-if="messages?.length" class="max-w-3xl divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-ui leading-5">
      <li v-for="f in messages" :key="f.id" class="px-2 py-1.5">
        <p class="flex flex-wrap items-baseline gap-x-1.5">
          <b class="font-semibold">{{ FEEDBACK_SHORT[f.kind] }}</b>
          <span class="min-w-0 wrap-anywhere">
            from
            <NuxtLink v-if="f.from" :to="{ path: '/admin/users', query: { q: f.from.email } }" :title="f.from.email">{{ f.from.name }}</NuxtLink>
            <template v-else>someone without an account</template>
          </span>
          <span class="text-xs text-slate-500">{{ day(f.createdAt) }}</span>
        </p>
        <p class="my-0.5 wrap-anywhere whitespace-pre-line">{{ f.message }}</p>
        <p class="text-xs wrap-anywhere text-slate-600">
          <template v-if="f.page">Came from <NuxtLink :to="f.page">{{ f.page }}</NuxtLink><br /></template>
          {{ f.email ?? "Left no address, so there's no way to answer." }}
        </p>
        <div class="mt-1 flex gap-1">
          <a v-if="f.email" :href="reply(f)" class="btn max-sm:h-9">Reply</a>
          <button type="button" class="btn max-sm:h-9" :disabled="action.pending.value" @click="change(() => setFeedbackDone(f.id, !done))">{{ done ? 'Open again' : 'Done' }}</button>
          <button v-if="done" type="button" class="btn btn-danger max-sm:h-9" :disabled="action.pending.value" @click="erase(f)">Delete</button>
        </div>
      </li>
    </ul>
    <p v-else class="text-ui text-slate-600">{{ done ? 'Nothing is done yet.' : 'No messages waiting.' }}</p>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </div>
</template>
