<script setup lang="ts">
import { resetPassword } from '~/services/auth'

/** Sets a new password. Opened from the link in the email, which has the token (`?token=`). */
// The address holds the token, so no other site may be told it and nothing should index it.
useSeoMeta({ title: 'Set a new password', referrer: 'no-referrer', robots: 'noindex' })

const route = useRoute()
const token = typeof route.query.token === 'string' ? route.query.token : ''
const password = ref('')
const pending = ref(false)
const error = ref('')
const state = ref<'form' | 'done' | 'old-link'>(token ? 'form' : 'old-link')

async function submit() {
  pending.value = true
  error.value = ''
  const problem = await resetPassword(token, password.value)
  pending.value = false
  if (problem) {
    if (problem.oldLink) state.value = 'old-link'
    else error.value = problem.error
    return
  }
  state.value = 'done'
  // Every session has ended, including one in this browser.
  await refreshMe()
}
</script>

<template>
  <div class="mx-auto max-w-xs py-6">
    <h1 class="mb-3 text-xl font-bold tracking-tight">Set a new password</h1>
    <p v-if="state === 'old-link'" class="text-[13px] text-slate-600">
      This link is incomplete, too old or already used. <NuxtLink to="/forgot-password">Ask for a new one</NuxtLink>.
    </p>
    <div v-else-if="state === 'done'" class="space-y-2 text-[13px] text-slate-600" role="status">
      <p>Your password is changed, and every device that was logged in has been logged out.</p>
      <NuxtLink to="/login" class="btn btn-primary">Log in</NuxtLink>
    </div>
    <form v-else class="space-y-2" @submit.prevent="submit">
      <div>
        <label for="password" class="field-label">New password</label>
        <input
          id="password"
          v-model="password"
          type="password"
          autocomplete="new-password"
          required
          minlength="8"
          maxlength="128"
          placeholder="At least 8 characters"
          class="input w-full"
        />
      </div>
      <FormErrors :errors="error ? [error] : []" />
      <button type="submit" class="btn btn-primary" :disabled="pending">Set password</button>
    </form>
  </div>
</template>
