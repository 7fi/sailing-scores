<script setup lang="ts">
import type { UnlinkedRecord } from '~~/shared/types/api'
import { claimSailor, findOwnRecords, useOwnRecords, withdrawClaim } from '~/services/profiles'

/** Welcome, for sailors: find their record and ask for it to be linked. */
defineProps<{ next: string }>()
defineEmits<{ done: [] }>()

const me = useMe()
const route = useRoute()
// Not awaited, so that the page changes at once.
const { data: suggested, pending: looking } = useOwnRecords(!me.value.sailor && !me.value.claim)
const typed = ref('')
const { found, search, searching } = useTypedSearch(findOwnRecords)

const action = useAction()
/** The record just asked for, which `me` has only the name of. */
const asked = ref<UnlinkedRecord>()
async function claim(record: UnlinkedRecord) {
  if (!(await action.run(() => claimSailor(record.slug)))) return
  asked.value = record
  await refreshMe()
}
async function withdraw() {
  if (await action.run(withdrawClaim)) await refreshMe()
}
</script>

<template>
  <WelcomeStep v-if="me.sailor" title="You're linked to your record" done @leave="$emit('done')">
    <p>Your account goes with <NuxtLink :to="`/profile/${me.sailor.slug}`" class="font-medium">{{ me.sailor.name }}</NuxtLink>.</p>
    <ResultsEmail v-if="me.canEmail" kind="my_results" />
  </WelcomeStep>

  <WelcomeStep v-else-if="me.claim" title="Request sent" done @leave="$emit('done')">
    <p>
      Someone who manages {{ asked?.team?.schoolName ?? 'the team' }} here, or who runs the site, checks that you're
      <span class="font-medium text-slate-900">{{ me.claim.sailor.name }}</span>. Then your results are on your home page, and your team's
      private pages open if it uses them. Everything else on the site works already.
      <button type="button" class="btn-link" :disabled="action.pending.value" @click="withdraw">Not you? Withdraw it</button>
    </p>
    <ResultsEmail v-if="me.canEmail" kind="my_results" />
    <p v-if="asked?.team">
      Are you a captain too?
      <NuxtLink :to="{ query: { ...route.query, as: 'coach', team: asked.team.slug } }">Ask to manage {{ asked.team.schoolName }}</NuxtLink>
    </p>
    <FormErrors :errors="action.errors.value" />
  </WelcomeStep>

  <WelcomeStep v-else title="Find your record" :done="false" @leave="$emit('done')">
    <p v-if="looking" class="text-slate-500" role="status">Looking for your name…</p>
    <template v-else-if="suggested?.length">
      <p>{{ suggested.length === 1 ? 'Is this you?' : 'Is one of these you?' }}</p>
      <OwnRecordList :records="suggested" :disabled="action.pending.value" @pick="claim" />
    </template>
    <p v-else class="break-words">
      There's no record for {{ me.user?.name }}. It may be under another name, or linked to an account already.
    </p>
    <FormErrors :errors="action.errors.value" />

    <div>
      <label for="find-record" class="field-label">{{ suggested?.length ? 'Not you? Search' : 'Search' }}</label>
      <input
        id="find-record"
        v-model="typed"
        type="search"
        autocomplete="off"
        autocapitalize="words"
        spellcheck="false"
        placeholder="Name, or name and team"
        class="input w-full max-sm:h-9 max-sm:text-base"
        @input="search(typed)"
      />
      <OwnRecordList v-if="found.length" :records="found" :disabled="action.pending.value" class="mt-1.5" @pick="claim" />
      <p v-else-if="typed.trim() && !searching" class="mt-1.5 text-slate-500" role="status">
        Nobody by that name, or their record is already linked to an account.
      </p>
    </div>
    <p class="border-t border-slate-200 pt-2 text-slate-600">
      Haven't raced in college yet? Then you have no record. Ask your coach to add you to the team's roster here, and
      come back to this from your profile.
    </p>
  </WelcomeStep>
</template>
