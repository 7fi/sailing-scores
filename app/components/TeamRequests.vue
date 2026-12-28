<script setup lang="ts">
import type { TeamRequest } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { decideTeamRequest, useTeamRequests } from '~/services/teams'

/**
 * People asking to manage a team the user can decide about (or `team` only), with what helps to tell whether they
 * should. Shows nothing when nobody's waiting, unless there's an `empty` text.
 */
const props = defineProps<{ team?: string; empty?: string }>()
const emit = defineEmits<{ decided: [] }>()

const me = useMe()
const waiting = computed(() => requestsWaiting(me.value, props.team))
const { data: requests, refresh } = await useTeamRequests(() => props.team, waiting.value > 0)
watch(waiting, () => refresh())

const decide = useAction()
async function answer(r: TeamRequest, approve: boolean) {
  const question = approve ? `Make ${r.user.name} (${r.user.email}) a ${r.role} of ${r.team.schoolName}?` : `Turn down ${r.user.name}?`
  if (!confirm(question)) return
  const ok = await decide.run(() => decideTeamRequest(r.id, approve))
  // Someone else may have answered it already, so the list is read again either way.
  await Promise.all([refreshMe(), refresh()])
  if (ok) emit('decided')
}

const day = (iso: string) => dateRange(iso.slice(0, 10), iso.slice(0, 10), true)
const people = (n: number) => `${n} ${n === 1 ? 'other person' : 'other people'}`
/** What's known about them, most telling first. */
function facts({ user, team, managers, refused }: TeamRequest): { text: string; good?: boolean; bad?: boolean }[] {
  const { sailor, domain } = user
  const domainText = !domain ? 'The address is at a service anyone can use' : domain.others ? `${people(domain.others)} on this team ${domain.others === 1 ? 'has' : 'have'} an address at ${domain.name}` : `Nobody else on this team has an address at ${domain.name} yet`
  return [
    user.confirmed ? { text: 'They confirmed this address is theirs', good: true } : { text: 'They haven\'t confirmed this address, so it may not be theirs', bad: true },
    { text: domainText, good: !!domain?.others },
    ...(sailor ? [{ text: `Linked to the sailor ${sailor.name}${sailor.gradYear ? `, class of ${sailor.gradYear}` : ''}${sailor.school ? `, ${sailor.school}` : ''}` }] : []),
    ...(user.manages.length ? [{ text: `Manages ${user.manages.map((t) => `${t.schoolName} (${t.role})`).join(', ')}` }] : []),
    { text: `Account made ${day(user.since)}` },
    { text: managers.length ? `${team.schoolName} is managed by ${managers.map((m) => `${m.name} (${m.role})`).join(', ')}` : `Nobody manages ${team.schoolName} yet` },
    ...(refused ? [{ text: `Turned down for this team ${refused === 1 ? 'once' : `${refused} times`} before`, bad: true }] : []),
  ]
}
</script>

<template>
  <section v-if="requests?.length || decide.errors.value.length || empty" id="requests">
    <SectionHeading>Requests to manage a team</SectionHeading>
    <ul v-if="requests?.length" class="max-w-3xl divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
      <li v-for="r in requests" :key="r.id" class="px-2 py-1.5">
        <p class="flex flex-wrap items-baseline gap-x-1.5">
          <span class="min-w-0 wrap-anywhere"><b class="font-semibold">{{ r.user.name }}</b> asks to be {{ r.role === 'coach' ? 'a coach' : r.role === 'captain' ? 'a captain' : 'a manager' }} of</span>
          <TeamLink :team="r.team" size="xs" />
          <span class="text-xs text-slate-500">{{ day(r.createdAt) }}</span>
        </p>
        <p class="wrap-anywhere">{{ r.user.email }}</p>
        <p v-if="r.note" class="my-0.5 border-l-2 border-slate-200 pl-2 wrap-anywhere whitespace-pre-line">{{ r.note }}</p>
        <ul class="text-xs leading-5 text-slate-600">
          <li v-for="f in facts(r)" :key="f.text" :class="{ 'text-emerald-800': f.good, 'text-amber-800': f.bad }">{{ f.text }}</li>
        </ul>
        <div class="mt-1 flex gap-1">
          <button type="button" class="btn max-sm:h-9" :disabled="decide.pending.value" @click="answer(r, true)">Approve</button>
          <button type="button" class="btn btn-danger max-sm:h-9" :disabled="decide.pending.value" @click="answer(r, false)">Turn down</button>
        </div>
      </li>
    </ul>
    <p v-if="requests?.length" class="mt-1 max-w-3xl text-xs text-slate-500">
      Whoever you approve can edit the team's roster, managers and RP, score the regattas it hosts, and open its private hub.
      If you can't tell who it is, ask the school, not the address above.
    </p>
    <p v-else-if="empty" class="text-[13px] text-slate-600">{{ empty }}</p>
    <FormErrors :errors="decide.errors.value" class="mt-1" />
  </section>
</template>
