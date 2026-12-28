<script setup lang="ts">
import type { CoachNotes } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { useHubData } from '~/services/hub'
import { deleteNote, useCoachNotes } from '~/services/notes'

/**
 * Private notes on one of the team's sailors, for the team's managers. Like the Manage tab it's under, it opens for
 * teams whose hub is off (see pages/hub/manage.vue), but not for site admins who aren't on the team.
 */
definePageMeta({ path: '/hub/:team()/manage/sailors/:sailor()', middleware: 'auth' })

const { team, sailor } = useRoute().params as { team: string; sailor: string }
const me = useMe()
const [{ data: page, error, refresh }, hub] = await Promise.all([
  useCoachNotes(team, sailor),
  // For the counts on the other tabs.
  inHub(me.value, team) ? useHubData(team) : null,
])
if (error.value || !page.value) {
  throw createError({ statusCode: error.value?.statusCode ?? 404, message: error.value ? apiErrors(error.value)[0] : 'Page not found', fatal: true })
}
useSeoMeta({ title: () => `Notes on ${page.value?.sailor.name ?? 'a sailor'}` })
const unread = computed(() => unreadIn(hub?.data.value?.channels ?? []))

const editing = ref<number | null>(null)
async function saved() {
  editing.value = null
  await refresh()
}

const remove = useAction()
async function removeNote(n: CoachNotes['notes'][number]) {
  if (!confirm(n.author ? `Delete this note by ${n.author}? They're no longer on the team.` : 'Delete this note?')) return
  await remove.run(() => deleteNote(team, sailor, n.id))
  await refresh()
}
</script>

<template>
  <div v-if="page">
    <HubHeader :team="page.team" :unread="unread" :to-answer="hub?.data.value?.toAnswer" />

    <div class="max-w-2xl space-y-3">
      <div>
        <h2 class="text-base font-semibold wrap-anywhere">
          Notes on {{ page.sailor.name }}
          <span v-if="page.sailor.gradYear" class="font-normal text-slate-500">class of {{ page.sailor.gradYear }}</span>
        </h2>
        <p class="text-[13px] text-slate-600">
          Only you can read a note, unless you share it with the team's coaches. Nobody else sees it or that it's here, including the sailor.
          <NuxtLink :to="`/profile/${page.sailor.slug}`">Public profile</NuxtLink>
        </p>
      </div>

      <CoachNoteForm :team="team" :page="page" @saved="saved()" />

      <FormErrors :errors="remove.errors.value" />
      <ul v-if="page.notes.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
        <li v-for="n in page.notes" :key="n.id" class="px-2 py-1.5">
          <CoachNoteForm v-if="editing === n.id" :team="team" :page="page" :note="n" @saved="saved()" @cancel="editing = null" />
          <template v-else>
            <p class="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-500">
              <b class="font-semibold text-slate-900">{{ dateRange(n.date, n.date, true) }}</b>
              <span class="min-w-0 wrap-anywhere">{{ n.author ? `${n.author}, shared with coaches` : n.shared ? 'Yours, shared with coaches' : 'Only you' }}</span>
              <span class="ml-auto flex gap-3">
                <button v-if="!n.author" type="button" class="btn-link max-sm:py-1.5" @click="editing = n.id">Edit</button>
                <button v-if="n.mayDelete" type="button" class="btn-link max-sm:py-1.5" :disabled="remove.pending.value" @click="removeNote(n)">Delete</button>
              </span>
            </p>
            <p class="wrap-anywhere whitespace-pre-line">{{ n.body }}</p>
          </template>
        </li>
      </ul>
      <p v-else class="text-[13px] text-slate-500">No notes yet.</p>
    </div>
  </div>
</template>
