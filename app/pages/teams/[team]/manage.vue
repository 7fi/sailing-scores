<script setup lang="ts">
import type { ManageRoster, ManagerRole, TeamManagers } from '~~/shared/types/api'
import { MANAGER_ROLES } from '~~/shared/validation/constants'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const api = computed(() => `/api/manage/teams/${route.params.team}`)
const seasonQuery = computed(() => (typeof route.query.season === 'string' ? { season: route.query.season } : {}))
const [{ data: roster, error, refresh: refreshRoster }, { data: managers, refresh: refreshManagers }] = await Promise.all([
  useFetch<ManageRoster & { team: { slug: string; schoolName: string; nickname: string; city: string | null; state: string | null; conference: { abbreviation: string; name: string } | null } }>(
    () => `${api.value}/roster`,
    { query: seasonQuery },
  ),
  useFetch<TeamManagers>(() => `${api.value}/managers`),
])
if (error.value || !roster.value) {
  throw createError({ statusCode: error.value?.statusCode ?? 404, message: error.value ? apiErrors(error.value)[0] : 'Team not found', fatal: true })
}
useSeoMeta({ title: () => `Manage ${roster.value?.team.schoolName ?? 'team'}` })
const me = useMe()
const season = computed(() => roster.value!.season.slug)

// ---------------------------------------------------------------- roster
const rosterAction = useAction()
const picked = ref<number[]>([])
async function addPicked() {
  const body = { season: season.value, sailorIds: picked.value }
  if (await rosterAction.run(() => $fetch(`${api.value}/roster`, { method: 'POST', body }))) {
    picked.value = []
    await refreshRoster()
  }
}
const sailor = reactive({ firstName: '', lastName: '', gradYear: null as number | null, gender: null as 'M' | 'F' | 'X' | null })
async function createSailor() {
  const body = { season: season.value, ...sailor, gradYear: sailor.gradYear || null }
  if (await rosterAction.run(() => $fetch(`${api.value}/roster`, { method: 'POST', body }))) {
    Object.assign(sailor, { firstName: '', lastName: '', gradYear: null, gender: null })
    await refreshRoster()
  }
}
async function removeSailor(s: { id: number; name: string }) {
  if (!confirm(`Take ${s.name} off the ${roster.value!.season.name} roster?`)) return
  const opts = { method: 'DELETE' as const, query: { season: season.value } }
  if (await rosterAction.run(() => $fetch(`${api.value}/roster/${s.id}`, opts))) await refreshRoster()
}

// ---------------------------------------------------------------- managers
const managerAction = useAction()
const manager = reactive({ email: '', role: 'manager' as ManagerRole })
async function addManager() {
  if (await managerAction.run(() => $fetch(`${api.value}/managers`, { method: 'POST', body: manager }))) {
    manager.email = ''
    await Promise.all([refreshManagers(), refreshMe()])
  }
}
async function removeManager(m: { userId: string; name: string }) {
  const self = m.userId === me.value.user?.id
  if (!confirm(self ? 'Remove yourself as a manager? You will lose access to this page.' : `Remove ${m.name} as a manager?`)) return
  if (!(await managerAction.run(() => $fetch(`${api.value}/managers/${m.userId}`, { method: 'DELETE' })))) return
  await refreshMe()
  if (self && !me.value.isAdmin) await navigateTo(`/teams/${route.params.team}`)
  else await refreshManagers()
}
</script>

<template>
  <div v-if="roster">
    <TeamHeader :team="roster.team" :season="roster.season" :seasons="roster.seasons" />

    <div class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section class="min-w-0">
        <SectionHeading>
          {{ roster.season.name }} roster <span class="font-normal normal-case">{{ roster.roster.length }} sailors</span>
        </SectionHeading>
        <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-white">
          <table class="text-[13px] leading-5">
            <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" class="px-2 py-1 text-left">Sailor</th>
                <th scope="col" class="px-2 py-1 text-right">Class</th>
                <th scope="col" class="px-2 py-1 text-right" title="Races in this team's RP this season">Races</th>
                <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Account</th>
                <th scope="col" class="px-2 py-1"><span class="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="s in roster.roster" :key="s.id">
                <td class="px-2 py-0.5 sm:whitespace-nowrap">
                  <NuxtLink :to="`/profile/${s.slug}`">{{ s.name }}</NuxtLink>
                  <span v-if="s.claimed" class="ml-1 text-xs text-slate-500 sm:hidden">linked</span>
                </td>
                <td class="px-2 py-0.5 text-right text-slate-600 tabular-nums">{{ s.gradYear ?? '–' }}</td>
                <td class="px-2 py-0.5 text-right tabular-nums">{{ s.races || '–' }}</td>
                <td class="hidden px-2 py-0.5 text-slate-600 sm:table-cell">{{ s.claimed ? 'Linked' : '' }}</td>
                <td class="px-2 py-0.5">
                  <button
                    v-if="!s.races"
                    type="button"
                    class="px-1 text-slate-400 hover:text-red-700"
                    :aria-label="`Take ${s.name} off the roster`"
                    :disabled="rosterAction.pending.value"
                    @click="removeSailor(s)"
                  >
                    ×
                  </button>
                </td>
              </tr>
              <tr v-if="!roster.roster.length">
                <td colspan="5" class="px-2 py-3 text-center text-slate-500">Nobody on the roster yet.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <FormErrors :errors="rosterAction.errors.value" class="mt-1" />

        <div class="mt-3 grid gap-4 md:grid-cols-2">
          <form v-if="roster.others.length" @submit.prevent="addPicked">
            <SectionHeading>Add team sailors <span class="font-normal normal-case">not on this roster</span></SectionHeading>
            <div class="max-h-64 overflow-y-auto rounded border border-slate-200 bg-white text-[13px] leading-5">
              <label v-for="s in roster.others" :key="s.id" class="flex items-center gap-1.5 px-2 py-0.5 hover:bg-slate-50">
                <input v-model="picked" type="checkbox" :value="s.id" />
                {{ s.name }} <span class="text-xs text-slate-400">{{ s.gradYear }}</span>
              </label>
            </div>
            <button type="submit" class="btn mt-1.5" :disabled="!picked.length || rosterAction.pending.value">
              Add {{ picked.length || '' }} to roster
            </button>
          </form>

          <form @submit.prevent="createSailor">
            <SectionHeading>New sailor</SectionHeading>
            <div class="flex flex-wrap gap-1.5">
              <input v-model="sailor.firstName" required maxlength="64" placeholder="First name" aria-label="First name" class="input w-32" />
              <input v-model="sailor.lastName" required maxlength="64" placeholder="Last name" aria-label="Last name" class="input w-32" />
              <input
                v-model.number="sailor.gradYear"
                type="number"
                min="1950"
                max="2100"
                placeholder="Class of"
                aria-label="Graduation year"
                class="input w-24 tabular-nums"
              />
              <select v-model="sailor.gender" class="input" aria-label="Gender">
                <option :value="null">Gender</option>
                <option value="F">F</option>
                <option value="M">M</option>
                <option value="X">X</option>
              </select>
            </div>
            <button type="submit" class="btn mt-1.5" :disabled="rosterAction.pending.value">Create and add</button>
            <p class="mt-1 text-xs text-slate-500">Search first: a sailor who transferred already has a profile.</p>
          </form>
        </div>
      </section>

      <section v-if="managers">
        <SectionHeading>Managers</SectionHeading>
        <ul v-if="managers.managers.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
          <li v-for="m in managers.managers" :key="m.userId" class="flex items-center gap-2 px-2 py-0.5">
            <span class="min-w-0 truncate">{{ m.name }} <span class="text-slate-500">{{ m.email }}</span></span>
            <span class="ml-auto text-xs text-slate-500 capitalize">{{ m.role }}</span>
            <button
              type="button"
              class="px-1 text-slate-400 hover:text-red-700"
              :aria-label="`Remove ${m.name}`"
              :disabled="managerAction.pending.value"
              @click="removeManager(m)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="text-[13px] text-slate-500">No managers yet.</p>
        <form class="mt-1.5 flex gap-1.5" @submit.prevent="addManager">
          <input v-model="manager.email" type="email" required placeholder="Email of an account" aria-label="Manager email" class="input min-w-0 flex-1" />
          <select v-model="manager.role" class="input" aria-label="Role">
            <option v-for="r in MANAGER_ROLES" :key="r" :value="r" class="capitalize">{{ r[0]!.toUpperCase() + r.slice(1) }}</option>
          </select>
          <button type="submit" class="btn" :disabled="managerAction.pending.value">Add</button>
        </form>
        <p class="mt-1 text-xs text-slate-500">
          Managers edit the roster and RP, approve sailor claims, create regattas and score the ones the team hosts. Adding an
          existing manager changes their role.
        </p>
        <FormErrors :errors="managerAction.errors.value" class="mt-1" />
      </section>
    </div>
  </div>
</template>
