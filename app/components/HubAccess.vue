<script setup lang="ts">
import { setSailorRemoved, useHubData } from '~/services/hub'

/** Who can open the team's hub, and shutting sailors out of it. For the team's managers, on the manage page. */
const props = defineProps<{ team: string }>()
const { data: hub, refresh } = useHubData(() => props.team)

const choosing = ref(false)
const choices = computed(() =>
  (hub.value?.people ?? []).flatMap((p) => (p.sailorId && !p.role ? [{ value: p.sailorId, label: p.name, detail: p.gradYear ? String(p.gradYear) : undefined }] : [])),
)
const action = useAction()
async function choose() {
  // The roster may have been edited on this page since it was loaded.
  if (await action.run(refresh)) choosing.value = true
}
async function setRemoved(sailorId: number, name: string, removed: boolean) {
  choosing.value = false
  if (removed && !confirm(`Remove ${name} from the team hub? They lose its chat and events, and stay on the public roster.`)) return
  if (await action.run(() => setSailorRemoved(props.team, sailorId, removed))) await refresh()
}
</script>

<template>
  <div v-if="hub" class="mt-2 space-y-1.5 text-[13px] text-slate-600">
    <p>
      Managers can open it, and sailors on the roster this season or last who haven't graduated, once they link an account:
      they register, open their profile here and choose “Link it to your account”, and you approve it on your
      <NuxtLink to="/profile">profile</NuxtLink>.
    </p>
    <div v-if="hub.removed.length">
      <span class="font-medium">Removed from the hub:</span>
      <ul>
        <li v-for="s in hub.removed" :key="s.sailorId">
          <NuxtLink :to="`/profile/${s.slug}`">{{ s.name }}</NuxtLink>
          <button type="button" class="btn-link ml-2" :disabled="action.pending.value" @click="setRemoved(s.sailorId, s.name, false)">Let back in</button>
        </li>
      </ul>
    </div>
    <SearchSelect
      v-if="choosing"
      class="w-64 max-w-full"
      :items="choices"
      reset-on-pick
      label="Sailor to remove from the hub"
      placeholder="Find a sailor to remove…"
      @pick="(s) => setRemoved(s.value, s.label, true)"
    />
    <button v-else type="button" class="btn" :disabled="action.pending.value" @click="choose">Remove a sailor from the hub</button>
    <FormErrors :errors="action.errors.value" />
  </div>
</template>
