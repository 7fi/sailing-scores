<script setup lang="ts">
import { safeNext } from '~/utils/routes'

const route = useRoute()
const next = computed(() => safeNext(route.query.next))
const me = useMe()
if (me.value.user) await navigateTo(next.value, { replace: true })
useSeoMeta({ title: 'Sign up' })

const name = ref('')
const email = ref('')
const password = ref('')
const pending = ref(false)
const error = ref('')

async function submit() {
  pending.value = true
  error.value = ''
  const { error: e } = await authClient.signUp.email({
    name: name.value.trim(),
    email: email.value.trim(),
    password: password.value,
  })
  if (e) {
    error.value = e.message || 'Could not create the account.'
    pending.value = false
    return
  }
  await refreshMe()
  await navigateTo(next.value)
}
</script>

<template>
  <div class="mx-auto max-w-xs py-6">
    <h1 class="mb-1 text-xl font-bold tracking-tight">Sign up</h1>
    <p class="mb-3 text-[13px] text-slate-600">
      Sailors can link their profile once signed in. Coaches and captains are made team managers by an admin or another
      manager of the team.
    </p>
    <form class="space-y-2" @submit.prevent="submit">
      <div>
        <label for="name" class="field-label">Name</label>
        <input id="name" v-model="name" autocomplete="name" required maxlength="100" class="input w-full" />
      </div>
      <div>
        <label for="email" class="field-label">Email</label>
        <input id="email" v-model="email" type="email" autocomplete="email" required class="input w-full" />
      </div>
      <div>
        <label for="password" class="field-label">Password</label>
        <input
          id="password"
          v-model="password"
          type="password"
          autocomplete="new-password"
          required
          minlength="8"
          class="input w-full"
        />
        <p class="mt-0.5 text-xs text-slate-500">At least 8 characters.</p>
      </div>
      <FormErrors :errors="error ? [error] : []" />
      <button type="submit" class="btn btn-primary" :disabled="pending">Create account</button>
    </form>
    <p class="mt-3 text-[13px] text-slate-600">
      Have an account? <NuxtLink :to="{ path: '/sign-in', query: route.query }">Sign in</NuxtLink>
    </p>
  </div>
</template>
