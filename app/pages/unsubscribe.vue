<script setup lang="ts">
import { NOTIFICATION_LABELS } from '~~/shared/utils/notifications'
import { unsubscribe, useUnsubscribeLink } from '~/services/notifications'

/**
 * Opened from the link at the end of a notification (`?token=`), logged in or not. Opening it changes nothing,
 * because mail programs open links to check them; the buttons do.
 */
useSeoMeta({ title: 'Stop emails', referrer: 'no-referrer', robots: 'noindex' })

const route = useRoute()
const token = typeof route.query.token === 'string' ? route.query.token : ''
const { data: link } = await useUnsubscribeLink(token)
const name = computed(() => (link.value ? NOTIFICATION_LABELS[link.value.kind].name : ''))

const { pending, errors, run } = useAction()
async function stop(all: boolean) {
  if (await run(() => unsubscribe(token, all))) link.value = { ...link.value!, off: true, allOff: all || link.value!.allOff }
}
</script>

<template>
  <div class="mx-auto max-w-sm py-6 text-[13px] text-slate-600">
    <template v-if="link">
      <h1 class="mb-1 text-xl font-bold tracking-tight text-slate-900">{{ link.off ? 'Emails stopped' : 'Stop these emails?' }}</h1>
      <p v-if="link.allOff" role="status">You won't get any more notifications by email.</p>
      <p v-else-if="link.off" role="status">You won't get any more “{{ name }}” emails.</p>
      <p v-else>You're getting “{{ name }}” emails from {{ $config.public.siteName }}.</p>
      <div v-if="!link.allOff" class="mt-2 flex flex-wrap gap-2">
        <button v-if="!link.off" type="button" class="btn btn-primary" :disabled="pending" @click="stop(false)">Stop these</button>
        <button type="button" class="btn" :disabled="pending" @click="stop(true)">Stop all notifications</button>
      </div>
      <FormErrors :errors="errors" class="mt-1" />
      <p class="mt-3">You can turn them on again, one kind at a time, in <NuxtLink to="/settings#notifications">your settings</NuxtLink>.</p>
    </template>
    <template v-else>
      <h1 class="mb-1 text-xl font-bold tracking-tight text-slate-900">That link didn't work</h1>
      <p>It's incomplete or too old. <NuxtLink to="/settings#notifications">Log in</NuxtLink> to choose which emails you get.</p>
    </template>
  </div>
</template>
