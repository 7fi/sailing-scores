<script setup lang="ts">
import { logIn } from '~/services/auth'
import { safeNext } from '~/utils/routes'

const route = useRoute()
const next = computed(() => safeNext(route.query.next))
const me = useMe()
if (me.value.user) await navigateTo(next.value, { replace: true })
useSeoMeta({ title: 'Log in' })

const email = ref('')
const password = ref('')
const pending = ref(false)
const error = ref('')

async function submit() {
  pending.value = true
  error.value = ''
  const e = await logIn(email.value.trim(), password.value)
  if (e) {
    error.value = e
    pending.value = false
    return
  }
  await refreshMe()
  await moveFollowsToAccount()
  await navigateTo(next.value)
}
</script>

<template>
  <div class="mx-auto max-w-xs py-6">
    <h1 class="mb-3 text-xl font-bold tracking-tight">Log in</h1>
    <form class="space-y-2" @submit.prevent="submit">
      <div>
        <label for="email" class="field-label">Email</label>
        <input id="email" v-model="email" type="email" autocomplete="email" required placeholder="you@school.edu" class="input w-full" />
      </div>
      <div>
        <label for="password" class="field-label">Password</label>
        <input
          id="password"
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
          placeholder="Your password"
          class="input w-full"
        />
      </div>
      <FormErrors :errors="error ? [error] : []" />
      <button type="submit" class="btn btn-primary" :disabled="pending">Log in</button>
    </form>
    <p v-if="me.canEmail" class="mt-3 text-[13px]"><NuxtLink to="/forgot-password">Forgot your password?</NuxtLink></p>
    <p class="text-[13px] text-slate-600" :class="me.canEmail ? 'mt-1' : 'mt-3'">
      No account? <NuxtLink :to="{ path: '/register', query: route.query }">Register</NuxtLink>
    </p>
    <KeptFollowsNote />
  </div>
</template>
