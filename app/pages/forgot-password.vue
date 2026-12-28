<script setup lang="ts">
import { requestPasswordReset } from '~/services/auth'

/** Asks for a link to set a new password. The answer is the same whether or not the address has an account. */
useSeoMeta({ title: 'Forgot your password?' })

const me = useMe()
const email = ref(me.value.user?.email ?? '')
const sentTo = ref('')
const pending = ref(false)
const error = ref('')

async function submit() {
  pending.value = true
  error.value = ''
  const address = email.value.trim()
  error.value = (await requestPasswordReset(address)) ?? ''
  if (!error.value) sentTo.value = address
  pending.value = false
}
</script>

<template>
  <div class="mx-auto max-w-xs py-6">
    <h1 class="mb-1 text-xl font-bold tracking-tight">Forgot your password?</h1>
    <p v-if="!me.canEmail" class="text-[13px] text-slate-600">
      This site can't send email yet, so there's no way to set a new password from here. Ask one of the site's admins for help.
    </p>
    <div v-else-if="sentTo" class="space-y-2 text-[13px] text-slate-600" role="status">
      <p>
        If <span class="font-medium break-words text-slate-900">{{ sentTo }}</span> has an account, we've sent it a link to set a new
        password. The link works for an hour.
      </p>
      <p>Nothing after a few minutes? Look in your spam folder, or check that it's the address you registered with.</p>
      <button type="button" class="btn-link" @click="sentTo = ''">Try again</button>
    </div>
    <template v-else>
      <p class="mb-3 text-[13px] text-slate-600">Enter the address you registered with, and we'll send you a link to set a new one.</p>
      <form class="space-y-2" @submit.prevent="submit">
        <div>
          <label for="email" class="field-label">Email</label>
          <input id="email" v-model="email" type="email" autocomplete="email" required placeholder="you@school.edu" class="input w-full" />
        </div>
        <FormErrors :errors="error ? [error] : []" />
        <button type="submit" class="btn btn-primary" :disabled="pending">Send the link</button>
      </form>
    </template>
    <p class="mt-3 text-[13px]"><NuxtLink to="/login">Back to log in</NuxtLink></p>
  </div>
</template>
