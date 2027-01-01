<script setup lang="ts">
/**
 * Top of the team's private pages: whose hub it is, the way back to the public team page, and the
 * tabs. The Manage tab is also open to people outside the hub (site admins, and managers whose hub is
 * off), who get no Events, Attendance and Chat.
 */
const props = defineProps<{
  team: { slug: string; schoolName: string }
  /** The season picker, on pages that have a season. */
  season?: { slug: string; name: string }
  seasons?: { slug: string; name: string }[]
  /** Unread chat messages. */
  unread?: number
  /** Practices this user still has to answer. */
  toAnswer?: number
}>()

useHubApp()
const install = useInstallPrompt()
async function installHub() {
  await install.value?.prompt()
  // The browser takes one answer for each offer, and makes another if it still can.
  install.value = null
}

const route = useRoute()
const me = useMe()
const base = computed(() => `/hub/${props.team.slug}`)
/** Sailor claims and requests to manage the team, to approve or turn down. */
const waiting = computed(() => claimsWaiting(me.value, props.team.slug) + requestsWaiting(me.value, props.team.slug))
const under = (path: string) => route.path === path || route.path.startsWith(`${path}/`)
const tabs = computed(() => [
  ...(inHub(me.value, props.team.slug)
    ? [
        {
          path: base.value,
          label: props.toAnswer ? `Events (${props.toAnswer})` : 'Events',
          active: route.path === base.value || under(`${base.value}/events`) || under(`${base.value}/weekends`),
        },
        { path: `${base.value}/attendance`, label: 'Attendance', active: under(`${base.value}/attendance`) },
        { path: `${base.value}/chat`, label: props.unread ? `Chat (${props.unread})` : 'Chat', active: under(`${base.value}/chat`) },
      ]
    : []),
  ...(canManageTeam(me.value, props.team.slug)
    ? [{ path: `${base.value}/manage`, label: waiting.value ? `Manage (${waiting.value})` : 'Manage', active: under(`${base.value}/manage`) }]
    : []),
])
</script>

<template>
  <div class="mb-3">
    <header class="flex items-center gap-3">
      <TeamBurgee :slug="team.slug" size="lg" :label="`${team.schoolName} burgee`" />
      <div class="min-w-0">
        <h1 class="text-xl font-bold tracking-tight">{{ team.schoolName }}</h1>
        <p class="flex flex-wrap gap-x-3 text-[13px] text-slate-600">
          Team hub
          <NuxtLink :to="{ path: `/teams/${team.slug}`, query: seasonQuery(route.query) }">Public team page</NuxtLink>
          <button v-if="install" type="button" class="btn-link" @click="installHub">Install the app</button>
        </p>
      </div>
    </header>
    <div class="mt-2 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200">
      <nav class="-mb-px flex max-w-full gap-0.5 overflow-x-auto whitespace-nowrap" aria-label="Team hub pages">
        <NuxtLink
          v-for="t in tabs"
          :key="t.path"
          :to="t.path"
          class="border-b-2 border-transparent px-2.5 py-1 text-[13px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:no-underline"
          :class="{ '!border-navy-700 !text-navy-900': t.active }"
          >{{ t.label }}</NuxtLink
        >
      </nav>
      <SeasonPicker
        v-if="season && seasons?.length"
        class="mb-1"
        :seasons="seasons"
        :current="season.slug"
        :to="(s) => `${route.path}?season=${s}`"
      />
    </div>
  </div>
</template>
