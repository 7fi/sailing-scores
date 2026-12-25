<script setup lang="ts">
import { setHubEnabled, useHubSwitch } from '~/services/hub'

/** Turns the team's private hub on or off, on the team's manage page. */
const props = defineProps<{ team: string }>()
const { data, refresh } = await useHubSwitch(() => props.team)
const me = useMe()
/** Site admins can turn it on for a team without being on the team themselves. */
const canOpen = computed(() => me.value.hubs.some((h) => h.slug === props.team))

const { pending, errors, run } = useAction()
async function set(enabled: boolean) {
  if (!enabled && !confirm('Turn off the team hub? Nobody can open its chat and events until it is turned on again. Nothing is deleted.')) return
  if (await run(() => setHubEnabled(props.team, enabled))) await Promise.all([refresh(), refreshMe()])
}
</script>

<template>
  <section v-if="data">
    <SectionHeading>Team hub</SectionHeading>
    <p class="text-[13px] text-slate-600">
      <template v-if="data.enabled">
        On: the team has private chat, events and a calendar<template v-if="canOpen">, in the <NuxtLink :to="`/teams/${team}/hub`">Events</NuxtLink> and
          <NuxtLink :to="`/teams/${team}/hub/chat`">Chat</NuxtLink> tabs</template>.
      </template>
      <template v-else>Private chat, events and a calendar for everyone on the roster. Only the team can see it.</template>
    </p>
    <button type="button" class="btn mt-1" :disabled="pending" @click="set(!data.enabled)">{{ data.enabled ? 'Turn off' : 'Turn on' }}</button>
    <FormErrors :errors="errors" class="mt-1" />
    <HubAccess v-if="data.enabled && canOpen" :team="team" />
  </section>
</template>
