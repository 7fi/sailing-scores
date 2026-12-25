<script setup lang="ts">
import type { AdminUser, ManagerRole } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { MANAGER_ROLES } from '~~/shared/validation/constants'
import { setSiteAdmin, useAdminUsers } from '~/services/admin'
import { useManageOptions } from '~/services/scoring'
import { addTeamManager, removeTeamManager } from '~/services/teams'

/**
 * Every account and its roles. Admins grant or remove the site admin role, and make people
 * coaches, captains or managers of a team (the same as adding them on the team's manage page).
 */
definePageMeta({ middleware: 'admin' })
useSeoMeta({ title: 'Users · Admin' })

const me = useMe()
// The filter lives in the URL (?q=) so a reload or a shared link shows the same list.
const { input: filter, value: q } = useQueryText('q')

const [{ data, refresh }, { data: options }] = await Promise.all([useAdminUsers(q), useManageOptions()])

const action = useAction()
async function setAdmin(u: AdminUser, admin: boolean) {
  if (!admin && !confirm(`Remove ${u.name}'s site admin role?`)) return
  if (await action.run(() => setSiteAdmin(u.id, admin))) await refresh()
}
async function removeRole(u: AdminUser, team: { slug: string; schoolName: string }) {
  if (!confirm(`Remove ${u.name} as a manager of ${team.schoolName}?`)) return
  if (await action.run(() => removeTeamManager(team.slug, u.id))) await refresh()
}

// Adding a team role, for one user at a time.
const adding = ref<string | null>(null)
const role = reactive<{ team: string | null; role: ManagerRole }>({ team: null, role: 'coach' })
const teamChoices = computed(() => teamPickItems(options.value?.teams ?? [], (t) => t.slug))
function startAdding(u: AdminUser) {
  adding.value = u.id
  Object.assign(role, { team: null, role: 'coach' })
}
async function addRole(u: AdminUser) {
  const team = role.team
  if (!team) return
  const body = { email: u.email, role: role.role }
  if (await action.run(() => addTeamManager(team, body))) {
    adding.value = null
    await refresh()
  }
}
</script>

<template>
  <div>
    <AdminTabs />
    <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <label class="w-full sm:w-72">
        <span class="sr-only">Filter users by name or email</span>
        <input v-model="filter" type="search" placeholder="Filter by name or email…" class="input w-full" />
      </label>
      <p v-if="data" class="text-[13px] text-slate-500">
        {{ data.users.length < data.total ? `Showing ${data.users.length} of ${data.total}` : `${data.total}` }}
        {{ data.total === 1 ? 'account' : 'accounts' }}
      </p>
    </div>
    <FormErrors :errors="action.errors.value" class="mb-2" />

    <div v-if="data" class="max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="min-w-full text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">User</th>
            <th scope="col" class="hidden px-2 py-1 text-left md:table-cell">Joined</th>
            <th scope="col" class="hidden px-2 py-1 text-left md:table-cell">Sailor</th>
            <th scope="col" class="px-2 py-1 text-left">Roles</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="u in data.users" :key="u.id" class="align-top">
            <td class="px-2 py-1">
              <NuxtLink v-if="u.profileSlug" :to="`/profile/${u.profileSlug}`" class="font-medium">{{ u.name }}</NuxtLink>
              <span v-else class="font-medium">{{ u.name }}</span>
              <span v-if="u.id === me.user?.id" class="ml-1 text-xs text-slate-400">you</span>
              <span class="block text-xs break-all text-slate-500">{{ u.email }}</span>
            </td>
            <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 md:table-cell">
              {{ dateRange(u.createdAt.slice(0, 10), u.createdAt.slice(0, 10), true) }}
            </td>
            <td class="hidden px-2 py-1 md:table-cell">
              <NuxtLink v-if="u.sailor" :to="`/profile/${u.sailor.slug}`">{{ u.sailor.name }}</NuxtLink>
              <span v-else class="text-slate-400">–</span>
            </td>
            <td class="px-2 py-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <span
                  v-if="u.admin"
                  class="inline-flex items-center gap-1 rounded border border-navy-100 bg-navy-50 px-1.5 text-xs text-navy-900"
                >
                  Site admin
                  <button
                    v-if="u.id !== me.user?.id"
                    type="button"
                    class="px-0.5 text-slate-500 hover:text-red-700"
                    :aria-label="`Remove ${u.name}'s site admin role`"
                    :disabled="action.pending.value"
                    @click="setAdmin(u, false)"
                  >
                    ×
                  </button>
                </span>
                <span
                  v-for="t in u.teams"
                  :key="t.slug"
                  class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 text-xs"
                >
                  <TeamBurgee :slug="t.slug" size="xs" />
                  <span><span class="capitalize">{{ t.role }}</span>, {{ t.schoolName }}</span>
                  <button
                    type="button"
                    class="px-0.5 text-slate-500 hover:text-red-700"
                    :aria-label="`Remove ${u.name} as ${t.role} of ${t.schoolName}`"
                    :disabled="action.pending.value"
                    @click="removeRole(u, t)"
                  >
                    ×
                  </button>
                </span>
                <template v-if="adding !== u.id">
                  <button type="button" class="btn-link text-xs" @click="startAdding(u)">Add team role</button>
                  <button v-if="!u.admin" type="button" class="btn-link text-xs" :disabled="action.pending.value" @click="setAdmin(u, true)">
                    Make admin
                  </button>
                </template>
              </div>
              <form v-if="adding === u.id" class="mt-1 flex flex-wrap items-center gap-1.5" @submit.prevent="addRole(u)">
                <SearchSelect
                  v-model="role.team"
                  :items="teamChoices"
                  required
                  :label="`Team for ${u.name}`"
                  placeholder="Choose a team…"
                  class="w-56 max-w-full"
                />
                <select v-model="role.role" class="input" :aria-label="`Role for ${u.name}`">
                  <option v-for="r in MANAGER_ROLES" :key="r" :value="r" class="capitalize">{{ r[0]!.toUpperCase() + r.slice(1) }}</option>
                </select>
                <button type="submit" class="btn btn-primary" :disabled="action.pending.value || !role.team">Add</button>
                <button type="button" class="btn" @click="adding = null">Cancel</button>
              </form>
            </td>
          </tr>
          <tr v-if="!data.users.length">
            <td colspan="4" class="px-2 py-4 text-center text-slate-500">No accounts match “{{ q }}”.</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
