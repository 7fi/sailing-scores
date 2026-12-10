<script setup lang="ts">
import type { AccountOverview, SeasonItem } from '~~/shared/types/api'
import type { Column } from '~/types/table'
import { dateRange } from '~~/shared/utils/format'

definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'Account' })

const me = useMe()
const { data, refresh } = await useFetch<AccountOverview>('/api/me/overview')

async function signOut() {
  await authClient.signOut()
  await refreshMe()
  await navigateTo('/')
}

// ---------------------------------------------------------------- claims
const claimAction = useAction()
async function withdraw() {
  if (await claimAction.run(() => $fetch('/api/me/claim', { method: 'DELETE' }))) await refreshMe()
}
const decide = useAction()
async function decideClaim(id: number, approve: boolean) {
  if (await decide.run(() => $fetch(`/api/manage/claims/${id}`, { method: 'POST', body: { approve } }))) await refresh()
}

// ---------------------------------------------------------------- seasons (admins)
const seasonColumns: Column<SeasonItem>[] = [
  { key: 'name', label: 'Season' },
  { key: 'dates', label: 'Dates' },
  { key: 'regattaCount', label: 'Regattas', align: 'right' },
]
const season = reactive({ name: '', startDate: '', endDate: '' })
const seasonAction = useAction()
async function addSeason() {
  if (await seasonAction.run(() => $fetch('/api/manage/seasons', { method: 'POST', body: season }))) {
    Object.assign(season, { name: '', startDate: '', endDate: '' })
    await refresh()
  }
}

// ---------------------------------------------------------------- password
const passwords = reactive({ current: '', next: '' })
const passwordState = reactive({ pending: false, error: '', done: false })
async function changePassword() {
  Object.assign(passwordState, { pending: true, error: '', done: false })
  const { error } = await authClient.changePassword({
    currentPassword: passwords.current,
    newPassword: passwords.next,
    revokeOtherSessions: true,
  })
  Object.assign(passwordState, { pending: false, error: error ? error.message || 'Could not change the password.' : '', done: !error })
  if (!error) Object.assign(passwords, { current: '', next: '' })
}
</script>

<template>
  <div v-if="me.user && data">
    <header class="mb-3 flex flex-wrap items-baseline gap-x-3">
      <h1 class="text-xl font-bold tracking-tight">{{ me.user.name }}</h1>
      <p class="text-[13px] text-slate-600">
        {{ me.user.email }}<template v-if="me.isAdmin"> · Site admin</template>
      </p>
      <button type="button" class="btn-link ml-auto" @click="signOut">Sign out</button>
    </header>

    <div class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="min-w-0 space-y-4">
        <section>
          <SectionHeading>
            Regattas you score
            <NuxtLink v-if="canCreateRegattas(me)" to="/regattas/new" class="ml-auto font-medium normal-case">New regatta</NuxtLink>
          </SectionHeading>
          <RegattaTable v-if="data.regattas.length" :regattas="data.regattas" show-year show-status />
          <p v-else class="text-[13px] text-slate-500">
            {{
              canCreateRegattas(me)
                ? 'None yet. Regattas you create, are added to as a scorer, or that your team hosts show up here.'
                : 'None. A team manager or an admin can add you as a scorer.'
            }}
          </p>
        </section>

        <section v-if="data.claims.length">
          <SectionHeading>Sailor claims to review</SectionHeading>
          <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-white">
            <table class="text-[13px] leading-5">
              <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" class="px-2 py-1 text-left">Sailor</th>
                  <th scope="col" class="px-2 py-1 text-left">Team</th>
                  <th scope="col" class="px-2 py-1 text-left">Claimed by</th>
                  <th scope="col" class="px-2 py-1 text-left">Asked</th>
                  <th scope="col" class="px-2 py-1"><span class="sr-only">Decision</span></th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="c in data.claims" :key="c.id">
                  <td class="px-2 py-1 whitespace-nowrap">
                    <NuxtLink :to="`/profile/${c.sailor.slug}`" class="font-medium">{{ c.sailor.name }}</NuxtLink>
                    <span v-if="c.sailor.gradYear" class="ml-1 text-xs text-slate-400">{{ c.sailor.gradYear }}</span>
                  </td>
                  <td class="px-2 py-1 whitespace-nowrap">
                    <TeamLink v-if="c.sailor.team" :team="c.sailor.team" size="xs" />
                    <span v-else class="text-slate-400">–</span>
                  </td>
                  <td class="px-2 py-1 whitespace-nowrap">{{ c.user.name }} <span class="text-slate-500">{{ c.user.email }}</span></td>
                  <td class="px-2 py-1 whitespace-nowrap text-slate-600">{{ dateRange(c.createdAt.slice(0, 10), c.createdAt.slice(0, 10)) }}</td>
                  <td class="space-x-1 px-2 py-1 whitespace-nowrap">
                    <button type="button" class="btn" :disabled="decide.pending.value" @click="decideClaim(c.id, true)">Approve</button>
                    <button type="button" class="btn btn-danger" :disabled="decide.pending.value" @click="decideClaim(c.id, false)">
                      Reject
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <FormErrors :errors="decide.errors.value" class="mt-1" />
        </section>

        <section v-if="me.isAdmin">
          <SectionHeading>Seasons</SectionHeading>
          <DataTable fit :columns="seasonColumns" :rows="data.seasons" :row-key="(s) => s.slug" :row-link="(s) => `/${s.slug}`">
            <template #cell-name="{ row }">
              <NuxtLink :to="`/${row.slug}`" class="font-medium whitespace-nowrap">{{ row.name }}</NuxtLink>
            </template>
            <template #cell-dates="{ row }">
              <span class="whitespace-nowrap text-slate-600">{{ dateRange(row.startDate, row.endDate, true) }}</span>
            </template>
            <template #cell-regattaCount="{ row }"><span class="tabular-nums">{{ row.regattaCount }}</span></template>
          </DataTable>
          <form class="mt-2 flex flex-wrap items-end gap-2" @submit.prevent="addSeason">
            <div>
              <label for="season-name" class="field-label">Name</label>
              <input id="season-name" v-model="season.name" required placeholder="Spring 2027" class="input w-36" />
            </div>
            <div>
              <label for="season-start" class="field-label">Start</label>
              <input id="season-start" v-model="season.startDate" type="date" required class="input" />
            </div>
            <div>
              <label for="season-end" class="field-label">End</label>
              <input id="season-end" v-model="season.endDate" type="date" required class="input" />
            </div>
            <button type="submit" class="btn" :disabled="seasonAction.pending.value">Add season</button>
          </form>
          <p class="mt-1 text-xs text-slate-500">The slug comes from the start date: f for August–December, s otherwise (f27, s28).</p>
          <FormErrors :errors="seasonAction.errors.value" class="mt-1" />
        </section>
      </div>

      <aside class="space-y-4">
        <section>
          <SectionHeading>Sailor profile</SectionHeading>
          <p v-if="me.sailor" class="text-[13px]">
            <NuxtLink :to="`/profile/${me.sailor.slug}`" class="font-medium">{{ me.sailor.name }}</NuxtLink>
          </p>
          <p v-else-if="me.claim" class="text-[13px] text-slate-600">
            You claimed <NuxtLink :to="`/profile/${me.claim.sailor.slug}`">{{ me.claim.sailor.name }}</NuxtLink>. A manager of the
            team will review it.
            <button type="button" class="btn-link" :disabled="claimAction.pending.value" @click="withdraw">Withdraw</button>
          </p>
          <p v-else class="text-[13px] text-slate-600">
            If you sail, <NuxtLink to="/search">search</NuxtLink> for yourself and choose “This is me” on your profile.
          </p>
          <FormErrors :errors="claimAction.errors.value" />
        </section>

        <section>
          <SectionHeading>Teams you manage</SectionHeading>
          <ul v-if="me.teams.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li v-for="t in me.teams" :key="t.slug" class="flex items-center gap-2 px-2 py-1">
              <TeamLink :team="t" />
              <span class="text-xs text-slate-500 capitalize">{{ t.role }}</span>
              <NuxtLink :to="`/teams/${t.slug}/manage`" class="ml-auto text-xs">Manage</NuxtLink>
            </li>
          </ul>
          <p v-else class="text-[13px] text-slate-500">
            {{ me.isAdmin ? 'None. As an admin you can manage any team from its page.' : 'None.' }}
          </p>
        </section>

        <section>
          <SectionHeading>Change password</SectionHeading>
          <form class="space-y-1.5" @submit.prevent="changePassword">
            <input
              v-model="passwords.current"
              type="password"
              autocomplete="current-password"
              required
              placeholder="Current password"
              aria-label="Current password"
              class="input w-full"
            />
            <input
              v-model="passwords.next"
              type="password"
              autocomplete="new-password"
              required
              minlength="8"
              placeholder="New password (8+ characters)"
              aria-label="New password"
              class="input w-full"
            />
            <FormErrors :errors="passwordState.error ? [passwordState.error] : []" />
            <p v-if="passwordState.done" class="text-[13px] text-slate-600">Password changed. Other devices were signed out.</p>
            <button type="submit" class="btn" :disabled="passwordState.pending">Change password</button>
          </form>
        </section>
      </aside>
    </div>
  </div>
</template>
