<script setup lang="ts">
import { register } from '~/services/auth'
import { safeNext } from '~/utils/routes'

const route = useRoute()
const me = useMe()
if (me.value.user) await navigateTo(safeNext(route.query.next), { replace: true })
useSeoMeta({ title: 'Register' })

const name = ref('')
const email = ref('')
const password = ref('')
const pending = ref(false)
const error = ref('')

async function submit() {
  pending.value = true
  error.value = ''
  const e = await register({ name: name.value.trim(), email: email.value.trim(), password: password.value })
  if (e) {
    error.value = e
    pending.value = false
    return
  }
  await refreshMe()
  await moveFollowsToAccount()
  await navigateTo({ path: '/welcome', query: { next: route.query.next } })
}
</script>

<template>
  <div class="mx-auto max-w-xs py-6">
    <h1 class="mb-1 text-xl font-bold tracking-tight">Register</h1>
    <p class="mb-3 text-[13px] text-slate-600">
      For sailors, coaches, and anyone who follows them. What you see is the same without an account; with one you can link
      your own results, run a team, or follow sailors on every device.
    </p>
    <form class="space-y-2" @submit.prevent="submit">
      <div>
        <label for="name" class="field-label">Name</label>
        <input id="name" v-model="name" autocomplete="name" required maxlength="100" placeholder="First and last name" class="input w-full" />
      </div>
      <div>
        <label for="email" class="field-label">Email</label>
        <input id="email" v-model="email" type="email" autocomplete="email" required placeholder="you@school.edu" class="input w-full" />
        <p v-if="me.canEmail" class="mt-0.5 text-xs text-slate-500">We'll send a link to confirm it's yours. You can log in without it.</p>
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
          placeholder="At least 8 characters"
          class="input w-full"
        />
      </div>
      <FormErrors :errors="error ? [error] : []" />
      <button type="submit" class="btn btn-primary" :disabled="pending">Create account</button>
    </form>
    <p class="mt-3 text-[13px] text-slate-600">
      Have an account? <NuxtLink :to="{ path: '/login', query: route.query }">Log in</NuxtLink>
    </p>
    <KeptFollowsNote />
  </div>
</template>
