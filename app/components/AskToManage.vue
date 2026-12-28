<script setup lang="ts">
import type { ManagerRole } from '~~/shared/types/api'
import { REQUEST_NOTE_MAX } from '~~/shared/validation/constants'
import { askToManage, withdrawTeamRequest } from '~/services/teams'

/**
 * "I coach this team": asks to manage it. A link that opens the form, or with `open` the form straight away. Shows
 * nothing to people who manage the team already. Signed-out visitors log in first and come back to the open form.
 */
const props = defineProps<{ team: { slug: string; schoolName: string }; open?: boolean }>()
const emit = defineEmits<{ asked: [] }>()

const route = useRoute()
const me = useMe()
const asked = computed(() => me.value.asked.find((t) => t.slug === props.team.slug))
const manages = computed(() => canManageTeam(me.value, props.team.slug))
const opened = ref(props.open || (!!me.value.user && route.query.ask === '1'))
watch(() => props.team.slug, () => (opened.value = props.open))
// It's under everything else on a team's page, so the form would open out of sight there.
const root = useTemplateRef<HTMLElement>('root')
async function openForm() {
  opened.value = true
  await nextTick()
  root.value?.scrollIntoView({ block: 'nearest' })
}

const labels: Record<ManagerRole, string> = { coach: 'Coach', captain: 'Captain', manager: 'Team manager' }
const roles = Object.entries(labels) as [ManagerRole, string][]
const form = reactive({ role: 'coach' as ManagerRole, note: '' })
const action = useAction()
async function ask() {
  if (!(await action.run(() => askToManage({ team: props.team.slug, ...form })))) return
  form.note = ''
  opened.value = props.open
  await refreshMe()
  emit('asked')
}
async function withdraw() {
  if (await action.run(() => withdrawTeamRequest(props.team.slug))) await refreshMe()
}
</script>

<template>
  <div v-if="!manages" id="ask" ref="root" class="text-[13px]">
    <p v-if="asked" class="text-slate-600">
      You asked to manage this team as {{ labels[asked.role].toLowerCase() }}. {{ me.canEmail ? "We'll email you once it's answered." : "" }}
      <button type="button" class="btn-link" :disabled="action.pending.value" @click="withdraw">Withdraw</button>
    </p>
    <NuxtLink v-else-if="!me.user" :to="{ path: '/login', query: { next: `/teams/${team.slug}?ask=1#ask` } }">I coach this team</NuxtLink>
    <button v-else-if="!opened" type="button" class="btn-link" @click="openForm">I coach this team</button>
    <form v-else class="max-w-md space-y-1.5 rounded border border-slate-200 bg-surface p-2" @submit.prevent="ask">
      <p class="font-semibold">Ask to manage {{ team.schoolName }}</p>
      <p class="text-xs text-slate-600">
        For coaches, captains and team managers. They edit the roster, say who sailed, and score the regattas the team hosts.
        Someone who runs the site or manages the team checks who you are first.
      </p>
      <label class="block">
        <span class="field-label">Your role</span>
        <select v-model="form.role" class="input max-sm:h-9 max-sm:text-base">
          <option v-for="[value, label] in roles" :key="value" :value="value">{{ label }}</option>
        </select>
      </label>
      <label class="block">
        <span class="field-label">How can we tell?</span>
        <textarea v-model="form.note" rows="2" :maxlength="REQUEST_NOTE_MAX" placeholder="A link to the team's staff page, or who to ask" class="input block w-full max-sm:text-base" />
      </label>
      <p class="text-xs text-slate-500">They see this note, your name and {{ me.user.email }}.</p>
      <div class="flex gap-1.5">
        <button type="submit" class="btn btn-primary max-sm:h-9" :disabled="action.pending.value">Send request</button>
        <button v-if="!props.open" type="button" class="btn max-sm:h-9" @click="opened = false">Cancel</button>
      </div>
    </form>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </div>
</template>
