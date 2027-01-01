<script setup lang="ts">
import type { NotificationKind, PushKind, Via } from '~~/shared/types/api'
import { PUSH_KINDS } from '~~/shared/validation/constants'
import { isEmailKind, NOTIFICATION_LABELS } from '~~/shared/utils/notifications'
import { sendConfirmation, setNotification, useNotificationSettings } from '~/services/notifications'

/**
 * Everything the site can tell someone, and whether it does: on their phone or other devices, and by email. Each switch is
 * saved as you change it. In the settings, and in the team hub for people who are in one.
 */
const me = useMe()
const { data: settings } = await useNotificationSettings()

/** Chat is only in the hub, and so is the way to turn on notifications on a device. */
const inAHub = computed(() => me.value.hubs.length > 0)
const ways = computed<Via[]>(() => [...(inAHub.value && me.value.pushKey ? ['push' as const] : []), ...(me.value.canEmail ? ['email' as const] : [])])
const WAYS: Record<Via, string> = { push: 'Phone', email: 'Email' }
const kinds = computed(() => PUSH_KINDS.filter((k) => (isEmailKind(k) || ways.value.includes('push')) && (k !== 'feedback' || me.value.isAdmin)))
const can = (via: Via, kind: PushKind) => via === 'push' || isEmailKind(kind)
const isOn = (via: Via, kind: PushKind) => (via === 'push' ? settings.value!.choices.push.kinds[kind] : settings.value!.choices.email.kinds[kind as NotificationKind])

const saving = useAction()
async function change(via: Via, kind: PushKind | 'all', event: Event) {
  const box = event.target as HTMLInputElement
  const saved = await saving.run(async () => {
    settings.value = await setNotification({ via, kind, on: box.checked } as Parameters<typeof setNotification>[0])
  })
  if (!saved) box.checked = !box.checked
}
async function reload() {
  settings.value = await $fetch('/api/me/notifications')
}

const sending = useAction()
const sent = ref(false)
async function confirmAgain() {
  sent.value = await sending.run(sendConfirmation)
}
const nothing = computed(() => ways.value.every((via) => !settings.value!.choices[via].on))
</script>

<template>
  <section v-if="settings && ways.length" id="notifications" class="scroll-mt-16 text-ui">
    <SectionHeading>Notifications</SectionHeading>
    <PushDevice v-if="ways.includes('push')" class="mb-2" @changed="reload" />
    <div v-if="ways.includes('email') && !settings.confirmed" class="mb-2 rounded border border-amber-500 bg-amber-50 px-2 py-1.5">
      <p v-if="sent" role="status">
        We've sent a link to <span class="font-medium break-words">{{ settings.email }}</span>. Open it to confirm the address, then
        reload this page.
      </p>
      <template v-else>
        <p>
          Emails start once you confirm that <span class="font-medium break-words">{{ settings.email }}</span> is yours.
        </p>
        <button type="button" class="btn mt-1" :disabled="sending.pending.value" @click="confirmAgain">Send me a link</button>
      </template>
      <FormErrors :errors="sending.errors.value" class="mt-1" />
    </div>

    <table class="w-full">
      <thead>
        <tr class="border-b border-slate-200 text-xs text-slate-500">
          <th scope="col" class="py-1 text-left font-medium">Tell me about</th>
          <th v-for="via in ways" :key="via" scope="col" class="w-14 py-1 text-center font-medium">{{ WAYS[via] }}</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100">
        <tr>
          <th scope="row" class="py-2 text-left font-medium md:py-1">Anything at all</th>
          <td v-for="via in ways" :key="via" class="text-center">
            <label class="-my-1 inline-flex p-2 md:p-1">
              <input type="checkbox" class="accent-navy-700" :aria-label="`Anything at all: ${WAYS[via]}`" :checked="settings.choices[via].on" :disabled="saving.pending.value" @change="change(via, 'all', $event)" />
            </label>
          </td>
        </tr>
        <tr v-for="kind in kinds" :key="kind" :class="{ 'text-slate-500': nothing }">
          <th scope="row" class="py-2 pr-2 text-left font-normal md:py-1">
            {{ NOTIFICATION_LABELS[kind].name }}
            <span class="block text-xs text-slate-500">{{ NOTIFICATION_LABELS[kind].when }}</span>
          </th>
          <td v-for="via in ways" :key="via" class="text-center">
            <label v-if="can(via, kind)" class="-my-1 inline-flex p-2 md:p-1" :class="{ 'opacity-40': !settings.choices[via].on }">
              <input
                type="checkbox"
                class="accent-navy-700"
                :aria-label="`${NOTIFICATION_LABELS[kind].name}: ${WAYS[via]}`"
                :checked="isOn(via, kind)"
                :disabled="!settings.choices[via].on || saving.pending.value"
                @change="change(via, kind, $event)"
              />
            </label>
            <span v-else class="text-slate-400" aria-hidden="true">–</span>
          </td>
        </tr>
      </tbody>
    </table>
    <FormErrors :errors="saving.errors.value" class="mt-1" />
    <div class="mt-1.5 space-y-1 text-xs text-slate-500">
      <p v-if="nothing">You're not getting any notifications. We still email you if you ask for a new password.</p>
      <template v-else>
        <p v-if="ways.length > 1 && settings.device">What your phone gets isn't emailed too, unless you tick Email as well.</p>
        <p>
          Between 10 pm and 8 am they wait until morning, except {{ ways.includes('push') ? 'chat, changes, and claims and requests' : 'about claims and requests' }}.
          <template v-if="ways.includes('push')">To hear less of one channel, open it and choose Details.</template>
        </p>
      </template>
    </div>
  </section>
</template>
