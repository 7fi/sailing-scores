<script setup lang="ts">
import { DISCORD, FEEDBACK_LABELS, pageBefore, type FeedbackKind } from '~~/shared/utils/feedback'
import { FEEDBACK_KINDS, FEEDBACK_MAX } from '~~/shared/validation/constants'
import { sendFeedback } from '~/services/feedback'

/** Writing to the people who run the site, with or without an account: what's broken, a question or an idea. */
useSeoMeta({ title: 'Contact', description: 'Report a problem, ask a question or suggest something.' })

const me = useMe()
const form = reactive({ kind: 'bug' as FeedbackKind, message: '', email: me.value.user?.email ?? '', website: '' })

/** The page they were on, which is often what it's about. Only the browser knows, also when they opened this in a new tab. */
const page = ref<string | null>(null)
const sendsPage = ref(true)
onMounted(() => (page.value = pageBefore(window.history.state?.back || document.referrer, location.origin)))

const HINTS: Record<FeedbackKind, string> = {
  bug: 'What you did, and what happened instead of what you expected',
  question: 'What would you like to know?',
  idea: 'What would you like to be able to do?',
}
const action = useAction()
const sent = ref<{ email: string } | null>(null)
async function send() {
  const email = form.email.trim()
  if (!(await action.run(() => sendFeedback({ ...form, email, page: sendsPage.value ? page.value : null })))) return
  sent.value = { email }
  form.message = ''
  await refreshMe()
}
</script>

<template>
  <div class="max-w-md">
    <h1 class="mb-1 text-xl font-bold tracking-tight">Contact</h1>
    <div v-if="sent" class="space-y-2 text-ui text-slate-600" role="status">
      <p class="font-medium text-slate-900">Thank you, your message is on its way.</p>
      <p v-if="sent.email">If it needs an answer, we'll write to <span class="break-words text-slate-900">{{ sent.email }}</span>.</p>
      <button type="button" class="btn-link" @click="sent = null">Write another</button>
    </div>
    <template v-else>
      <p class="mb-3 text-ui text-slate-600">Something wrong, a question or an idea? Write to the people who run the site.</p>
      <form class="space-y-2.5" @submit.prevent="send">
        <fieldset>
          <legend class="field-label">What is it?</legend>
          <div class="flex flex-wrap gap-x-4 gap-y-1 text-ui">
            <label v-for="k in FEEDBACK_KINDS" :key="k" class="flex items-center gap-1.5 max-sm:py-1">
              <input v-model="form.kind" type="radio" name="kind" :value="k" class="accent-navy-700" /> {{ FEEDBACK_LABELS[k] }}
            </label>
          </div>
        </fieldset>
        <label class="block">
          <span class="field-label">Message</span>
          <textarea v-model="form.message" required rows="6" :maxlength="FEEDBACK_MAX" :placeholder="HINTS[form.kind]" class="input block w-full max-sm:text-base" />
        </label>
        <label class="block">
          <span class="field-label">Your email, if you want an answer</span>
          <input v-model="form.email" type="email" autocomplete="email" maxlength="254" class="input w-full max-sm:h-9 max-sm:text-base" />
        </label>
        <!-- People don't see this, and programs that fill in forms do. -->
        <div class="hidden" aria-hidden="true">
          <label>Website <input v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off" /></label>
        </div>
        <label v-if="page" class="flex items-start gap-1.5 text-ui text-slate-600">
          <input v-model="sendsPage" type="checkbox" class="mt-1 accent-navy-700" />
          <span class="min-w-0">Say which page I came from: <span class="wrap-anywhere text-slate-900">{{ page }}</span></span>
        </label>
        <FormErrors :errors="action.errors.value" />
        <button type="submit" class="btn btn-primary max-sm:h-9" :disabled="action.pending.value">Send</button>
        <p class="text-xs text-slate-500">
          {{ me.user ? 'We also see the name and address of your account.' : "You don't need an account." }}
          <NuxtLink to="/privacy#contact">What we keep</NuxtLink>
        </p>
      </form>
    </template>
    <p class="mt-4 border-t border-slate-200 pt-3 text-ui text-slate-600">
      Or come to our <a :href="DISCORD" rel="noopener">Discord server</a>.
    </p>
  </div>
</template>
