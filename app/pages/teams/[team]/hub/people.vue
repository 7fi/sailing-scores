<script setup lang="ts">
import { setSailorRemoved } from '~/services/hub'

/** Everyone on the team, and for managers, who can't get in yet and who has been shut out. */
const { data: hub, team, refresh } = useHub()
const me = useMe()
useSeoMeta({ title: () => `People · ${hub.value.team.schoolName}` })

const waiting = computed(() => hub.value.people.filter((p) => !p.userId).length)
const action = useAction()
async function setRemoved(p: { sailorId: number; name: string }, removed: boolean) {
  if (removed && !confirm(`Remove ${p.name} from the team hub? They lose its chat and events, and stay on the public roster.`)) return
  if (await action.run(() => setSailorRemoved(team.value, p.sailorId, removed))) await refresh()
}
</script>

<template>
  <div class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[auto_minmax(0,1fr)]">
    <section class="min-w-0">
      <SectionHeading>People <span class="font-normal normal-case">{{ hub.people.length }}</span></SectionHeading>
      <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-white">
        <table class="text-[13px] leading-5">
          <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <tr>
              <th scope="col" class="px-2 py-1 text-left">Name</th>
              <th scope="col" class="px-2 py-1 text-right">Class</th>
              <th scope="col" class="px-2 py-1 text-left">Role</th>
              <th v-if="hub.manager" scope="col" class="px-2 py-1 text-left">Account</th>
              <th v-if="hub.manager" scope="col" class="px-2 py-1"><span class="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="p in hub.people" :key="p.key">
              <td class="px-2 py-0.5 sm:whitespace-nowrap">
                <NuxtLink v-if="p.slug" :to="`/profile/${p.slug}`">{{ p.name }}</NuxtLink>
                <template v-else>{{ p.name }}</template>
                <span v-if="p.userId === me.user?.id" class="ml-1 text-xs text-slate-500">you</span>
              </td>
              <td class="px-2 py-0.5 text-right text-slate-600 tabular-nums">{{ p.gradYear ?? '–' }}</td>
              <td class="px-2 py-0.5 text-slate-600 capitalize">{{ p.role ?? '' }}</td>
              <td v-if="hub.manager" class="px-2 py-0.5 text-slate-600">{{ p.userId ? 'Linked' : 'None yet' }}</td>
              <td v-if="hub.manager" class="px-2 py-0.5">
                <button
                  v-if="p.sailorId && !p.role"
                  type="button"
                  class="px-1 text-slate-400 hover:text-red-700"
                  :aria-label="`Remove ${p.name} from the hub`"
                  :disabled="action.pending.value"
                  @click="setRemoved({ sailorId: p.sailorId, name: p.name }, true)"
                >
                  ×
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <FormErrors :errors="action.errors.value" class="mt-1" />
    </section>
    <div v-if="hub.manager" class="max-w-md space-y-3 text-[13px] text-slate-600">
      <section>
        <SectionHeading>Who gets in</SectionHeading>
        <p>
          The team's managers, and sailors on its roster this season or last who haven't graduated. Edit both on the
          <NuxtLink :to="`/teams/${team}/manage`">Manage</NuxtLink> tab.
        </p>
        <p v-if="waiting" class="mt-1">
          {{ waiting }} {{ waiting === 1 ? 'sailor has' : 'sailors have' }} no account linked. To get in, they register, open
          their profile and choose “Link it to your account”. You then approve it from your
          <NuxtLink to="/profile">profile</NuxtLink>.
        </p>
      </section>
      <section v-if="hub.removed.length">
        <SectionHeading>Removed</SectionHeading>
        <ul>
          <li v-for="s in hub.removed" :key="s.sailorId">
            <NuxtLink :to="`/profile/${s.slug}`">{{ s.name }}</NuxtLink>
            <button type="button" class="btn-link ml-2" :disabled="action.pending.value" @click="setRemoved(s, false)">Let back in</button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
