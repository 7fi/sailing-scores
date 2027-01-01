<script setup lang="ts">
import type { ManagerRole } from '~~/shared/types/api'
import { MANAGER_ROLES } from '~~/shared/validation/constants'
import { addTeamManager, addToRoster, removeFromRoster, removeTeamManager, useManagedRoster, useTeamManagers } from '~/services/teams'
import { useHubData } from '~/services/hub'
import { useNotedSailors } from '~/services/notes'

/**
 * A team's roster, managers and hub switch, for its managers and site admins. It's the hub's Manage tab,
 * but not a child of pages/hub/[team].vue: it has to open for teams whose hub is off, and for site
 * admins who aren't on the team.
 */
definePageMeta({ path: '/hub/:team()/manage', middleware: 'auth' })

const route = useRoute()
const me = useMe()
const team = computed(() => String((route.params as { team: string }).team))
const requestedSeason = () => (typeof route.query.season === 'string' ? route.query.season : undefined)
/** Notes are for people on the team: a site admin who isn't has none and isn't shown the column. */
const takesNotes = me.value.teams.some((t) => t.slug === team.value)
const [{ data: roster, error, refresh: refreshRoster }, { data: managers, refresh: refreshManagers }, hub, noted] = await Promise.all([
  useManagedRoster(team, requestedSeason),
  useTeamManagers(team),
  // For the counts on the other tabs.
  inHub(me.value, team.value) ? useHubData(team) : null,
  takesNotes ? useNotedSailors(team.value) : null,
])
if (error.value || !roster.value) {
  throw createError({ statusCode: error.value?.statusCode ?? 404, message: error.value ? apiErrors(error.value)[0] : 'Team not found', fatal: true })
}
useSeoMeta({ title: () => `Manage ${roster.value?.team.schoolName ?? 'team'}` })
const unread = computed(() => unreadIn(hub?.data.value?.channels ?? []))
const season = computed(() => roster.value!.season.slug)

// ---------------------------------------------------------------- roster
const rosterAction = useAction()
const picked = ref<number[]>([])
/** Whoever was on the last roster is in the list above this one while that's offered. */
const others = computed(() => {
  const listed = new Set(roster.value?.previous?.sailors.map((s) => s.id))
  return roster.value?.others.filter((s) => !listed.has(s.id)) ?? []
})
watch(season, () => (picked.value = []))
async function add(sailorIds: number[]) {
  const body = { season: season.value, sailorIds, newSailors: [] }
  if (await rosterAction.run(() => addToRoster(team.value, body))) {
    picked.value = []
    await refreshRoster()
  }
}
async function removeSailor(s: { id: number; name: string }) {
  if (!confirm(`Take ${s.name} off the ${roster.value!.season.name} roster?`)) return
  if (await rosterAction.run(() => removeFromRoster(team.value, s.id, season.value))) await refreshRoster()
}

// ---------------------------------------------------------------- notes
const notesPage = (sailor: string) => `/hub/${team.value}/manage/sailors/${sailor}`
const notesOn = computed(() => new Map(noted?.data.value?.map((s) => [s.id, s.notes])))
/** Sailors with notes who aren't in the table, so nothing somebody wrote is out of reach. */
const notedElsewhere = computed(() => {
  const listed = new Set(roster.value?.roster.map((s) => s.id))
  return noted?.data.value?.filter((s) => !listed.has(s.id)) ?? []
})

// ---------------------------------------------------------------- managers
const managerAction = useAction()
/** Coaches see the notes other coaches share, so only they and site admins can make one. */
const roles = computed(() => MANAGER_ROLES.filter((r) => r !== 'coach' || canMakeCoach(me.value, team.value)))
const manager = reactive({ email: '', role: 'manager' as ManagerRole })
async function addManager() {
  if (await managerAction.run(() => addTeamManager(team.value, manager))) {
    manager.email = ''
    await Promise.all([refreshManagers(), refreshMe()])
  }
}
async function removeManager(m: { userId: string; name: string }) {
  const self = m.userId === me.value.user?.id
  if (!confirm(self ? 'Remove yourself as a manager? You will lose access to this page.' : `Remove ${m.name} as a manager?`)) return
  if (!(await managerAction.run(() => removeTeamManager(team.value, m.userId)))) return
  await refreshMe()
  if (self && !me.value.isAdmin) await navigateTo(`/teams/${team.value}`)
  else await refreshManagers()
}
</script>

<template>
  <div v-if="roster" class="hub-page">
    <HubHeader :team="roster.team" :unread="unread" :to-answer="hub?.data.value?.toAnswer" />
    <div class="min-w-0">
      <ClaimsToReview :team="team" class="mb-4" @decided="refreshRoster()" />
      <TeamRequests :team="team" class="mb-4" @decided="refreshManagers()" />

      <div class="grid items-start gap-x-6 gap-y-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section class="min-w-0">
          <div class="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <SectionHeading class="!mb-0">
              Roster <span class="font-normal normal-case">{{ roster.roster.length }} sailors</span>
            </SectionHeading>
            <SeasonPicker class="max-md:ml-auto" :seasons="roster.seasons" :current="season" :to="(s) => `${route.path}?season=${s}`" />
          </div>
          <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
            <table class="text-ui leading-5">
              <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" class="px-2 py-1 text-left">Sailor</th>
                  <th scope="col" class="px-2 py-1 text-right">Class</th>
                  <th scope="col" class="px-2 py-1 text-right"><Hint text="Races in this team's RP this season">Races</Hint></th>
                  <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Account</th>
                  <th v-if="takesNotes" scope="col" class="px-2 py-1 text-right" ><Hint text="Notes on them that you can read">Notes</Hint></th>
                  <th scope="col" class="py-1 md:px-2"><span class="sr-only">Remove</span></th>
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
                  <td v-if="takesNotes" class="px-2 py-0.5 text-right tabular-nums">
                    <NuxtLink :to="notesPage(s.slug)" class="-mr-2 px-2" :class="{ 'text-slate-400': !notesOn.has(s.id) }" :aria-label="notesOn.has(s.id) ? `Notes on ${s.name}: ${notesOn.get(s.id)}` : `Add a note on ${s.name}`">{{ notesOn.get(s.id) ?? '+' }}</NuxtLink>
                  </td>
                  <td class="py-0.5 md:px-2">
                    <button
                      v-if="!s.races"
                      type="button"
                      class="px-1 text-slate-400 hover:text-red-700 max-md:-my-0.5 max-md:px-3 max-md:py-2"
                      :aria-label="`Take ${s.name} off the roster`"
                      :disabled="rosterAction.pending.value"
                      @click="removeSailor(s)"
                    >
                      ×
                    </button>
                  </td>
                </tr>
                <tr v-if="!roster.roster.length">
                  <td colspan="6" class="px-2 py-3 text-center text-slate-500">Nobody on the roster yet.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="notedElsewhere.length" class="mt-1 text-xs text-slate-500">
            Notes on sailors not on this roster:
            <template v-for="(s, i) in notedElsewhere" :key="s.id"><template v-if="i">, </template><NuxtLink :to="notesPage(s.slug)">{{ s.name }} ({{ s.notes }})</NuxtLink></template>
          </p>
          <FormErrors :errors="rosterAction.errors.value" class="mt-1" />

          <RosterCopy v-if="roster.previous" class="mt-3" :previous="roster.previous" :pending="rosterAction.pending.value" @add="add" />
          <div class="mt-3 grid items-start gap-4 *:min-w-0 md:grid-cols-2">
            <form v-if="others.length" @submit.prevent="add(picked)">
              <SectionHeading>Add team sailors <span class="font-normal normal-case">not on this roster</span></SectionHeading>
              <RosterPicker v-model="picked" :sailors="others" />
              <button type="submit" class="btn mt-1.5" :disabled="!picked.length || rosterAction.pending.value">
                Add {{ picked.length || '' }} to the roster
              </button>
            </form>
            <RosterNames :key="season" :team="team" :season="roster.season" @changed="refreshRoster()" />
          </div>
        </section>

        <div class="min-w-0 space-y-4">
          <section v-if="managers">
            <SectionHeading>Managers</SectionHeading>
            <ul v-if="managers.managers.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-ui leading-5">
              <li v-for="m in managers.managers" :key="m.userId" class="flex items-center gap-2 px-2 py-0.5">
                <span class="min-w-0 truncate">{{ m.name }} <span class="text-slate-500">{{ m.email }}</span></span>
                <span class="ml-auto text-xs text-slate-500 capitalize">{{ m.role }}</span>
                <button
                  type="button"
                  class="px-1 text-slate-400 hover:text-red-700 max-md:-my-0.5 max-md:px-3 max-md:py-2"
                  :aria-label="`Remove ${m.name}`"
                  :disabled="managerAction.pending.value"
                  @click="removeManager(m)"
                >
                  ×
                </button>
              </li>
            </ul>
            <p v-else class="text-ui text-slate-500">No managers yet.</p>
            <form class="mt-1.5 flex gap-1.5" @submit.prevent="addManager">
              <input v-model="manager.email" type="email" required placeholder="Email of an account" aria-label="Manager email" class="input min-w-0 flex-1" />
              <select v-model="manager.role" class="input" aria-label="Role">
                <option v-for="r in roles" :key="r" :value="r" class="capitalize">{{ r[0]!.toUpperCase() + r.slice(1) }}</option>
              </select>
              <button type="submit" class="btn" :disabled="managerAction.pending.value">Add</button>
            </form>
            <p class="mt-1 text-xs text-slate-500">
              Managers edit the roster and RP, approve sailor claims, create regattas and score the ones the team hosts. Adding an
              existing manager changes their role.<template v-if="!canMakeCoach(me, team)"> Only a coach or a site admin can add a coach.</template>
            </p>
            <FormErrors :errors="managerAction.errors.value" class="mt-1" />
          </section>
          <HubSwitch :team="roster.team.slug" />
        </div>
      </div>
    </div>
  </div>
</template>
