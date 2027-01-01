<script setup lang="ts">
import type { AccountDeletion } from '~~/shared/types/api'
import { deleteAccount, fetchAccountDeletion } from '~/services/auth'
import { nameList } from '~/utils/teamRacing'

/** At the end of the settings: delete your account, after saying what goes and what stays, and your password once more. */
const emit = defineEmits<{ deleted: [] }>()
const me = useMe()
const open = ref(false)
const password = ref('')
const about = ref<AccountDeletion | null>(null)

const opening = useAction()
async function start() {
  password.value = ''
  deleting.errors.value = []
  if (await opening.run(async () => (about.value = await fetchAccountDeletion()))) open.value = true
}
const deleting = useAction()
async function confirmed() {
  if (!(await deleting.run(() => deleteAccount(password.value)))) return
  open.value = false
  emit('deleted')
}
/** Whether they've been in a team's private pages, which keep what belongs to the team. */
const onTeam = computed(() => me.value.hubs.length > 0)
const teams = computed(() => nameList((about.value?.onlyManagerOf ?? []).map((t) => t.schoolName)))
</script>

<template>
  <section id="delete" class="scroll-mt-16">
    <SectionHeading>Delete account</SectionHeading>
    <p class="text-slate-600">For good. Regatta results stay on the site, as they would without an account.</p>
    <button type="button" class="btn btn-danger mt-1.5" :disabled="opening.pending.value" @click="start">Delete my account…</button>
    <FormErrors :errors="opening.errors.value" class="mt-1" />

    <AppDialog v-model="open" title="Delete your account?">
      <p v-if="about?.onlyAdmin" class="text-sm">You're the only site admin. Make someone else one first, under <NuxtLink to="/admin/users">Admin</NuxtLink>.</p>
      <form v-else class="space-y-2.5 text-sm" @submit.prevent="confirmed">
        <p v-if="teams" class="rounded border border-amber-500 bg-amber-50 px-2 py-1.5">
          Nobody else manages {{ teams }}. To hand over first, add someone under Manage. Otherwise nobody can look after
          {{ about!.onlyManagerOf.length > 1 ? 'these teams' : 'the team' }} until a site admin makes someone a manager.
        </p>
        <div>
          <h3 class="font-semibold">What goes</h3>
          <ul class="list-disc pl-5">
            <li>Your login, name and email address</li>
            <li>Who you follow, your settings and your calendar address</li>
            <li v-if="me.teams.length">Your role in managing {{ nameList(me.teams.map((t) => t.schoolName)) }}</li>
            <li v-if="onTeam">What you answered about coming to practices{{ me.sailor ? '' : ', and your place in them' }}</li>
          </ul>
        </div>
        <div>
          <h3 class="font-semibold">What stays</h3>
          <ul class="list-disc pl-5">
            <li v-if="me.sailor">{{ me.sailor.name }}'s results and public page, which you can link to a new account</li>
            <li v-else>Regatta results</li>
            <li v-if="onTeam && me.sailor">That sailor's place on the team: rosters, lineups, pairs, cars, attendance, and weekends they can't make</li>
            <li v-if="canCreateRegattas(me)">Regattas, practices and lineups you made</li>
            <li v-if="onTeam">Messages in your team's chat, without your name. Delete those first if you want them gone.</li>
          </ul>
        </div>
        <label class="block">
          <span class="field-label">Your password</span>
          <input v-model="password" type="password" autocomplete="current-password" required placeholder="Your password" class="input w-full max-w-60" />
        </label>
        <FormErrors :errors="deleting.errors.value" />
        <div class="flex gap-2">
          <button type="submit" class="btn btn-danger" :disabled="deleting.pending.value || !password">Delete my account</button>
          <button type="button" class="btn" @click="open = false">Keep it</button>
        </div>
      </form>
    </AppDialog>
  </section>
</template>
