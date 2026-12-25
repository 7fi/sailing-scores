<script setup lang="ts">
import type { HubChannel, HubPerson } from '~~/shared/types/hub'
import { createChannel, setChannelArchived, updateChannel } from '~/services/hub'

/** Create a channel, or rename one, change who's in it and archive it. */
const props = defineProps<{ channel?: HubChannel; people?: HubPerson[] }>()
const emit = defineEmits<{ saved: [id: number]; cancel: [] }>()
const { team, refresh } = useHub()

const name = ref(props.channel?.name ?? '')
const audience = ref({ everyone: props.channel?.everyone ?? true, people: props.people?.map((p) => p.key) ?? [] })

const { pending, errors, run } = useAction()
async function save() {
  const body = { name: name.value, ...audience.value }
  await run(async () => {
    const id = props.channel ? props.channel.id : (await createChannel(team.value, body)).id
    if (props.channel) await updateChannel(team.value, id, body)
    await refresh()
    emit('saved', id)
  })
}
async function setArchived(archived: boolean) {
  const { id } = props.channel!
  if (archived && !confirm(`Archive ${props.channel!.name}? People can still read it, but not write in it.`)) return
  await run(async () => {
    await setChannelArchived(team.value, id, archived)
    await refresh()
    emit('saved', id)
  })
}
</script>

<template>
  <form class="max-w-2xl space-y-2.5 rounded border border-slate-200 bg-surface p-2.5" @submit.prevent="save">
    <label class="block">
      <span class="field-label">Name</span>
      <input v-model="name" required maxlength="80" class="input w-full max-w-72" />
    </label>
    <div>
      <span class="field-label">Who can see it</span>
      <HubAudience v-model="audience" :labels="{ everyone: 'Everyone on the team', some: 'Only some people' }" :chosen="people" />
      <p v-if="!audience.everyone" class="mt-1 text-xs text-slate-500">
        {{ channel ? '' : "You're added too. " }}Other managers can see the channel's name and who's in it, but not its messages.
      </p>
    </div>
    <FormErrors :errors="errors" />
    <div class="flex gap-1.5">
      <button type="submit" class="btn btn-primary" :disabled="pending">{{ channel ? 'Save' : 'Create' }}</button>
      <button type="button" class="btn" @click="emit('cancel')">Cancel</button>
      <button v-if="channel" type="button" class="btn ml-auto" :disabled="pending" @click="setArchived(!channel.archived)">
        {{ channel.archived ? 'Bring back from archive' : 'Archive' }}
      </button>
    </div>
  </form>
</template>
