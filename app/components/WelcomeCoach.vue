<script setup lang="ts">
import { useTeams } from '~/services/teams'
import { teamPickItems } from '~/utils/pickItems'

/** Welcome, for coaches, captains and team managers: pick the team and ask to manage it. */
const props = defineProps<{ next: string }>()
defineEmits<{ done: [] }>()

const me = useMe()
const route = useRoute()
const { data: teams } = useTeams()
const items = computed(() => teamPickItems((teams.value ?? []).map((t) => ({ ...t, conference: t.conference?.abbreviation ?? null })), (t) => t.slug))

// Someone who came from a team's page, or has just asked for their record on it, has picked it already.
const slug = ref<string | null>((typeof route.query.team === 'string' && route.query.team) || (/^\/teams\/([a-z0-9-]+)/.exec(props.next)?.[1] ?? null))
const team = computed(() => teams.value?.find((t) => t.slug === slug.value))
const asked = computed(() => !!team.value && me.value.asked.some((t) => t.slug === slug.value))
const manages = computed(() => !!team.value && canManageTeam(me.value, team.value.slug))
</script>

<template>
  <WelcomeStep :title="asked ? 'Request sent' : 'Which team?'" :done="asked || manages" @leave="$emit('done')">
    <div v-if="!asked">
      <label for="coach-team" class="field-label">Team</label>
      <SearchSelect v-model="slug" :items="items" input-id="coach-team" placeholder="Type a school…" />
    </div>
    <template v-if="team">
      <p v-if="manages">You manage {{ team.schoolName }} already. <NuxtLink :to="`/hub/${team.slug}/manage`">Open its Manage page</NuxtLink></p>
      <AskToManage v-else :key="team.slug" :team="team" open />
    </template>
    <p v-if="asked">
      Once you manage {{ team?.schoolName }}, you can fill in its roster, turn on private pages for practices and chat, and score
      the regattas it hosts. Until then you see what everyone sees.
    </p>
  </WelcomeStep>
</template>
