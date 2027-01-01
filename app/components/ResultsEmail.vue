<script setup lang="ts">
import { setNotification, useNotificationSettings } from '~/services/notifications'

/** One box to get emails about results, which are off until someone asks for them. The rest are on the profile. */
const props = defineProps<{ kind: 'my_results' | 'followed_results' }>()
const { data: settings } = useNotificationSettings()
const email = computed(() => settings.value?.choices.email)

const saving = useAction()
async function change(event: Event) {
  const box = event.target as HTMLInputElement
  const saved = await saving.run(async () => {
    settings.value = await setNotification({ via: 'email', kind: props.kind, on: box.checked })
  })
  if (!saved) box.checked = !box.checked
}
</script>

<template>
  <!-- With all emails turned off on the profile, this one box would do nothing. -->
  <div v-if="settings && email?.on">
    <label class="flex items-baseline gap-2">
      <input type="checkbox" class="accent-navy-700" :checked="email.kinds[kind]" :disabled="saving.pending.value" @change="change" />
      Email me when {{ kind === 'my_results' ? 'my' : 'their' }} results are final
    </label>
    <p v-if="email.kinds[kind] && !settings.confirmed" class="mt-0.5 ml-5 text-xs text-slate-500">
      Emails start once you've opened the link we sent to <span class="break-words">{{ settings.email }}</span>.
    </p>
    <FormErrors :errors="saving.errors.value" class="mt-1" />
  </div>
</template>
