<script setup lang="ts">
import type { MyProfileInput } from '~~/shared/validation/schemas'
import { dateRange } from '~~/shared/utils/format'
import { changePassword as changeAccountPassword, logOut as endSession } from '~/services/auth'
import { removeSavedPlace, useSavedPlaces } from '~/services/places'
import {
  decideClaim as decideSailorClaim,
  updateMyProfile,
  useAccountOverview,
  useMyProfile,
  useProfile,
  withdrawClaim,
} from '~/services/profiles'
import { placeRegion } from '~/services/weather'

/**
 * The signed-in user's profile: the public profile, plus what only they see: their email, their
 * details to edit, regattas to score, sailor claims to review, and their password.
 */
definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'Your profile' })

const me = useMe()
const route = useRoute()
// The season of "Regattas you score" lives in the URL (?season=f24); without one the server picks the latest.
const season = computed(() => (typeof route.query.season === 'string' ? route.query.season : undefined))
const [{ data: mine, refresh: refreshMine }, { data: overview, refresh: refreshOverview }, { data: places, refresh: refreshPlaces }] =
  await Promise.all([useMyProfile(), useAccountOverview(season), useSavedPlaces(true)])
const { data: pub, refresh: refreshPublic } = await useProfile(() => mine.value?.slug ?? me.value.profileSlug ?? '')
const profile = computed(() => (pub.value && 'profile' in pub.value ? pub.value.profile : null))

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
    await Promise.all([refreshMine(), refreshPublic(), refreshMe()])
    saved.value = true
  }
}

// ---------------------------------------------------------------- claims
const claimAction = useAction()
async function withdraw() {
  if (await claimAction.run(withdrawClaim)) await refreshMe()
}
const decide = useAction()
async function decideClaim(id: number, approve: boolean) {
  if (await decide.run(() => decideSailorClaim(id, approve))) await refreshOverview()
}

// ---------------------------------------------------------------- saved places
const placeAction = useAction()
async function unsave(id: number) {
  if (await placeAction.run(() => removeSavedPlace(id))) await refreshPlaces()
}

// ---------------------------------------------------------------- password
const passwords = reactive({ current: '', next: '' })
const passwordState = reactive({ pending: false, error: '', done: false })
async function changePassword() {
  Object.assign(passwordState, { pending: true, error: '', done: false })
  const error = await changeAccountPassword(passwords.current, passwords.next)
  Object.assign(passwordState, { pending: false, error: error ?? '', done: !error })
  if (!error) Object.assign(passwords, { current: '', next: '' })
}
</script>

<template>
  <ProfileView v-if="me.user && mine && profile && overview" :profile="profile" hide-scoring @changed="refreshPublic">
    <template #details>
      <p class="text-[13px] text-slate-600">
        {{ mine.email }} <span class="text-xs text-slate-400">· only you can see your email</span>
      </p>
    </template>
    <template #actions>
      <NuxtLink :to="`/profile/${mine.slug}`" class="btn hover:no-underline">View public profile</NuxtLink>
      <button type="button" class="btn" @click="logOut">Log out</button>
    </template>

    <template #top>
      <section class="mb-4">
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
          <p v-if="saved && !dirty" class="self-center text-[13px] text-slate-600">Saved.</p>
        </form>
        <p class="mt-1 text-xs text-slate-500">
          {{
            mine.hasSailor
              ? 'Your name and class year also update your sailing record.'
              : 'Your name shows on your public profile and to people you follow.'
          }}
        </p>
        <FormErrors :errors="saveAction.errors.value" class="mt-1" />
      </section>
    </template>

    <template #main>
      <section>
        <SectionHeading>
          Regattas you score
          <NuxtLink v-if="canCreateRegattas(me)" to="/regattas/new" class="ml-auto font-medium normal-case">New regatta</NuxtLink>
        </SectionHeading>
        <div v-if="overview.seasons.length > 1 && overview.season" class="mb-1.5 flex flex-wrap items-center gap-2 text-[13px]">
          <SeasonPicker :seasons="overview.seasons" :current="overview.season" :to="(slug) => `/profile?season=${slug}`" />
          <span class="text-slate-500">
            {{ overview.regattas.length }} {{ overview.regattas.length === 1 ? 'regatta' : 'regattas' }} ·
            {{ overview.seasons.length }} seasons in all
          </span>
        </div>
        <RegattaTable v-if="overview.regattas.length" :regattas="overview.regattas" show-status />
        <p v-else class="text-[13px] text-slate-500">
          {{
            canCreateRegattas(me)
              ? 'None yet. Regattas you create, are added to as a scorer, or that your team hosts show up here.'
              : 'None. A team manager or an admin can add you as a scorer.'
          }}
        </p>
      </section>
      <section v-if="overview.claims.length">
        <SectionHeading>Sailor claims to review</SectionHeading>
        <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
          <table class="text-[13px] leading-5">
            <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" class="px-2 py-1 text-left">Sailor</th>
                <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Team</th>
                <th scope="col" class="px-2 py-1 text-left">Claimed by</th>
                <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Asked</th>
                <th scope="col" class="px-2 py-1"><span class="sr-only">Decision</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="c in overview.claims" :key="c.id">
                <td class="px-2 py-1">
                  <NuxtLink :to="`/profile/${c.sailor.slug}`" class="font-medium">{{ c.sailor.name }}</NuxtLink>
                  <span v-if="c.sailor.gradYear" class="ml-1 text-xs text-slate-400">{{ c.sailor.gradYear }}</span>
                </td>
                <td class="hidden px-2 py-1 whitespace-nowrap sm:table-cell">
                  <TeamLink v-if="c.sailor.team" :team="c.sailor.team" size="xs" />
                  <span v-else class="text-slate-400">–</span>
                </td>
                <td class="px-2 py-1">
                  {{ c.user.name }} <span class="block text-xs text-slate-500">{{ c.user.email }}</span>
                </td>
                <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 sm:table-cell">
                  {{ dateRange(c.createdAt.slice(0, 10), c.createdAt.slice(0, 10)) }}
                </td>
                <td class="px-2 py-1 whitespace-nowrap">
                  <span class="flex flex-wrap gap-1">
                    <button type="button" class="btn" :disabled="decide.pending.value" @click="decideClaim(c.id, true)">Approve</button>
                    <button type="button" class="btn btn-danger" :disabled="decide.pending.value" @click="decideClaim(c.id, false)">Reject</button>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <FormErrors :errors="decide.errors.value" class="mt-1" />
      </section>
    </template>

    <template #aside>
      <section>
        <SectionHeading>
          Saved places · {{ places?.length ?? 0 }}
          <span class="ml-auto text-xs font-normal normal-case">only you can see these</span>
        </SectionHeading>
        <ul v-if="places?.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="p in places" :key="p.id" class="row flex items-center gap-2 px-2 py-1">
            <RowLink :to="`/details/${p.id}`" />
            <span class="min-w-0 flex-1">
              <NuxtLink :to="`/details/${p.id}`" class="block truncate font-medium">{{ p.name }}</NuxtLink>
              <span class="block truncate text-xs text-slate-500">{{ placeRegion(p) }}</span>
            </span>
            <button
              type="button"
              class="grid size-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-red-700"
              :title="`Remove ${p.name}`"
              :aria-label="`Remove ${p.name} from your saved places`"
              :disabled="placeAction.pending.value"
              @click="unsave(p.id)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="text-[13px] text-slate-500">
          <NuxtLink to="/search">Search</NuxtLink> for a town and choose “Save place” to keep it here and see its wind on the home page.
        </p>
        <FormErrors :errors="placeAction.errors.value" class="mt-1" />
      </section>
      <section v-if="!me.sailor">
        <SectionHeading>Sailing record</SectionHeading>
        <p v-if="me.claim" class="text-[13px] text-slate-600">
          You claimed <NuxtLink :to="`/profile/${me.claim.sailor.slug}`">{{ me.claim.sailor.name }}</NuxtLink>. A manager of the
          team will review it.
          <button type="button" class="btn-link" :disabled="claimAction.pending.value" @click="withdraw">Withdraw</button>
        </p>
        <p v-else class="text-[13px] text-slate-600">
          If you sail, <NuxtLink to="/search">search</NuxtLink> for yourself and choose “Link it to your account” on your
          sailor profile. Your results then show here.
        </p>
        <FormErrors :errors="claimAction.errors.value" />
      </section>
      <section>
        <SectionHeading>Change password</SectionHeading>
        <form class="space-y-1.5" @submit.prevent="changePassword">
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
          <p v-if="passwordState.done" class="text-[13px] text-slate-600">Password changed. Other devices were logged out.</p>
          <button type="submit" class="btn" :disabled="passwordState.pending">Change password</button>
        </form>
      </section>
    </template>
  </ProfileView>
</template>
