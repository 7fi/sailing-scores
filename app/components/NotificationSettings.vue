<script setup lang="ts">
import type { NotificationKind } from '~~/shared/types/api'
import { NOTIFICATION_KINDS } from '~~/shared/validation/constants'
import { NOTIFICATION_LABELS } from '~~/shared/utils/notifications'
import { sendConfirmation, setNotification, useNotificationSettings } from '~/services/notifications'

/** Which notifications you get by email. Each switch is saved as you change it. */
const { data: settings } = await useNotificationSettings()

const saving = useAction()
async function change(kind: NotificationKind | 'all', event: Event) {
  const box = event.target as HTMLInputElement
  const saved = await saving.run(async () => {
    settings.value = await setNotification({ kind, on: box.checked })
  })
  if (!saved) box.checked = !box.checked
}

const sending = useAction()
const sent = ref(false)
async function confirmAgain() {
  sent.value = await sending.run(sendConfirmation)
}
</script>

<template>
  <section v-if="settings" id="notifications" class="scroll-mt-16">
    <SectionHeading>Email notifications</SectionHeading>
    <div v-if="!settings.confirmed" class="mb-2 rounded border border-amber-500 bg-amber-50 px-2 py-1.5 text-[13px]">
      <p v-if="sent" role="status">
        We've sent a link to <span class="font-medium break-words">{{ settings.email }}</span>. Open it to confirm the address, then
        reload this page.
      </p>
      <template v-else>
        <p>
          Notifications start once you confirm that <span class="font-medium break-words">{{ settings.email }}</span> is yours.
        </p>
        <button type="button" class="btn mt-1" :disabled="sending.pending.value" @click="confirmAgain">Send me a link</button>
      </template>
      <FormErrors :errors="sending.errors.value" class="mt-1" />
    </div>
    <label class="flex items-baseline gap-2 text-[13px] font-medium">
      <input type="checkbox" class="accent-navy-700" :checked="settings.on" :disabled="saving.pending.value" @change="change('all', $event)" />
      Email me about:
    </label>
    <ul class="mt-1 ml-5 space-y-1">
      <li v-for="kind in NOTIFICATION_KINDS" :key="kind">
        <label class="flex items-baseline gap-2 text-[13px]" :class="{ 'opacity-50': !settings.on }">
          <input
            type="checkbox"
            class="accent-navy-700"
            :checked="settings.kinds[kind]"
            :disabled="!settings.on || saving.pending.value"
            @change="change(kind, $event)"
          />
          <span>
            {{ NOTIFICATION_LABELS[kind].name }}
            <span class="block text-xs text-slate-500">{{ NOTIFICATION_LABELS[kind].when }}</span>
          </span>
        </label>
      </li>
    </ul>
    <p class="mt-1.5 text-xs text-slate-500">
      {{ settings.on ? 'Between 10 pm and 8 am they wait until morning, except about claims and requests.' : "You're not getting any notifications. We still email you if you ask for a new password." }}
    </p>
    <FormErrors :errors="saving.errors.value" class="mt-1" />
  </section>
</template>
