<script setup lang="ts">
import type { MyProfileInput } from '~~/shared/validation/schemas'
import { changePassword as changeAccountPassword, logOut as endSession } from '~/services/auth'
import { updateMyProfile, useMyProfile } from '~/services/profiles'

/** Everything about the signed-in user's account that can be changed. What they've done is on their profile. */
definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'Settings' })

const me = useMe()
const advanced = useAdvancedMode()
const { data: mine, refresh: refreshMine } = await useMyProfile()
/** On phones the way back to the team hub, whose installed app has no Back button. */
const hub = computed(() => me.value.hubs[0])

async function logOut() {
  await endSession()
  await refreshMe()
  await navigateTo('/')
}

// ---------------------------------------------------------------- details
// A number input's v-model gives a number once typed in, and '' when empty.
const details = reactive<{ firstName: string; lastName: string; gradYear: string | number }>({ firstName: '', lastName: '', gradYear: '' })
const yearText = () => String(details.gradYear ?? '').trim()
const reset = () =>
  Object.assign(details, {
    firstName: mine.value?.firstName ?? '',
    lastName: mine.value?.lastName ?? '',
    gradYear: mine.value?.gradYear?.toString() ?? '',
  })
watch(mine, reset, { immediate: true })
const dirty = computed(
  () =>
    !!mine.value &&
    (details.firstName !== mine.value.firstName ||
      details.lastName !== mine.value.lastName ||
      yearText() !== (mine.value.gradYear?.toString() ?? '')),
)
const saveAction = useAction()
const saved = ref(false)
async function save() {
  saved.value = false
  const body: MyProfileInput = {
    firstName: details.firstName,
    lastName: details.lastName,
    gradYear: yearText() ? Number(yearText()) : null,
  }
  if (await saveAction.run(() => updateMyProfile(body))) {
    await Promise.all([refreshMine(), refreshMe()])
    saved.value = true
  }
}

// ---------------------------------------------------------------- password
const { keep } = usePush()
const passwords = reactive({ current: '', next: '' })
const passwordState = reactive({ pending: false, error: '', done: false })
async function changePassword() {
  Object.assign(passwordState, { pending: true, error: '', done: false })
  const error = await changeAccountPassword(passwords.current, passwords.next)
  Object.assign(passwordState, { pending: false, error: error ?? '', done: !error })
  if (error) return
  Object.assign(passwords, { current: '', next: '' })
  // It's a new session, and this browser's notifications went with the old one.
  keep().catch(() => {})
}

// ---------------------------------------------------------------- deleting the account
const deleted = ref(false)
async function onDeleted() {
  deleted.value = true
  await refreshMe()
}
</script>

<template>
  <div v-if="deleted" role="status">
    <h1 class="mb-1 text-xl font-bold tracking-tight">Your account is deleted</h1>
    <p class="text-ui text-slate-600">You're logged out everywhere. <NuxtLink to="/">Go to the home page</NuxtLink></p>
  </div>
  <div v-else-if="me.user && mine" class="max-w-xl space-y-5 text-ui">
    <header class="flex flex-col gap-x-3 gap-y-1.5 sm:flex-row sm:items-center">
      <div class="min-w-0 flex-1">
        <h1 class="text-xl font-bold tracking-tight">Settings</h1>
        <p class="break-words text-slate-600">{{ mine.email }} <span class="text-xs text-slate-400">· only you can see your email</span></p>
      </div>
      <div class="flex shrink-0 gap-1.5">
        <NuxtLink v-if="hub" :to="`/hub/${hub.slug}`" class="btn md:hidden">Team hub</NuxtLink>
        <NuxtLink to="/profile" class="btn">Your profile</NuxtLink>
        <button type="button" class="btn" @click="logOut">Log out</button>
      </div>
    </header>

    <section>
      <SectionHeading>Your details</SectionHeading>
      <form class="flex flex-wrap items-end gap-2" @submit.prevent="save">
        <div>
          <label for="me-first" class="field-label">First name</label>
          <input id="me-first" v-model="details.firstName" required maxlength="64" autocomplete="given-name" placeholder="First name" class="input w-40" />
        </div>
        <div>
          <label for="me-last" class="field-label">Last name</label>
          <input id="me-last" v-model="details.lastName" maxlength="64" autocomplete="family-name" placeholder="Last name" class="input w-40" />
        </div>
        <div>
          <label for="me-year" class="field-label">Class year</label>
          <input
            id="me-year"
            v-model="details.gradYear"
            type="number"
            min="1950"
            max="2100"
            inputmode="numeric"
            placeholder="2028"
            class="input w-20 tabular-nums"
          />
        </div>
        <button type="submit" class="btn btn-primary" :disabled="saveAction.pending.value || !dirty">Save</button>
        <button v-if="dirty" type="button" class="btn" @click="reset">Cancel</button>
        <p v-if="saved && !dirty" class="self-center text-slate-600">Saved.</p>
      </form>
      <p class="mt-1 text-xs text-slate-500">
        {{
          mine.hasSailor
            ? 'Your name and class year also update your sailing record.'
            : 'Your name shows to your team in its hub, and to managers and scorers you work with. You have no public profile.'
        }}
      </p>
      <FormErrors :errors="saveAction.errors.value" class="mt-1" />
    </section>

    <NotificationSettings />

    <section>
      <SectionHeading>Display</SectionHeading>
      <label class="flex items-baseline gap-2">
        <input v-model="advanced" type="checkbox" class="accent-navy-700" />
        <span>
          Advanced stats
          <span class="block text-xs text-slate-500">Shows every finish on regatta pages, and more on sailors' stats pages, such as how they do by wind. Only in this browser.</span>
        </span>
      </label>
    </section>

    <section>
      <SectionHeading>Counting visits</SectionHeading>
      <VisitSwitch />
      <p class="text-xs text-slate-500">They're counted without your name or account. <NuxtLink to="/privacy#visits">What we count</NuxtLink></p>
    </section>

    <section>
      <SectionHeading>Change password</SectionHeading>
      <form class="max-w-60 space-y-1.5" @submit.prevent="changePassword">
        <label class="block">
          <span class="field-label">Current password</span>
          <input
            v-model="passwords.current"
            type="password"
            autocomplete="current-password"
            required
            placeholder="Current password"
            class="input w-full"
          />
        </label>
        <label class="block">
          <span class="field-label">New password</span>
          <input
            v-model="passwords.next"
            type="password"
            autocomplete="new-password"
            required
            minlength="8"
            placeholder="At least 8 characters"
            class="input w-full"
          />
        </label>
        <FormErrors :errors="passwordState.error ? [passwordState.error] : []" />
        <p v-if="passwordState.done" class="text-slate-600">Password changed. Other devices were logged out.</p>
        <button type="submit" class="btn" :disabled="passwordState.pending">Change password</button>
      </form>
    </section>

    <DeleteAccount @deleted="onDeleted" />
  </div>
</template>
