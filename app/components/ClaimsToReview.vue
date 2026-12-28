<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'
import { decideClaim, useClaims } from '~/services/profiles'

/**
 * People who say they're one of the sailors on a team the user manages (or on `team` only), to approve or
 * reject. Shows nothing when nobody's waiting.
 */
const props = defineProps<{ team?: string }>()
const emit = defineEmits<{ decided: [] }>()

const me = useMe()
const waiting = computed(() => claimsWaiting(me.value, props.team))
const { data: claims, refresh } = await useClaims(() => props.team, waiting.value > 0)
watch(waiting, () => refresh())

const decide = useAction()
async function answer(id: number, approve: boolean) {
  const ok = await decide.run(() => decideClaim(id, approve))
  // Someone else may have answered it already, so the list is read again either way.
  await Promise.all([refreshMe(), refresh()])
  if (ok) emit('decided')
}
</script>

<template>
  <section v-if="claims?.length || decide.errors.value.length" id="claims">
    <SectionHeading>Sailor claims <span class="font-normal normal-case">accounts asking to be linked to a sailor</span></SectionHeading>
    <div v-if="claims?.length" class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Sailor</th>
            <th v-if="!team" scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Team</th>
            <th scope="col" class="px-2 py-1 text-left">Claimed by</th>
            <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Asked</th>
            <th scope="col" class="px-2 py-1"><span class="sr-only">Decision</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="c in claims" :key="c.id">
            <td class="px-2 py-1">
              <NuxtLink :to="`/profile/${c.sailor.slug}`" class="font-medium">{{ c.sailor.name }}</NuxtLink>
              <span v-if="c.sailor.gradYear" class="ml-1 text-xs text-slate-400">{{ c.sailor.gradYear }}</span>
            </td>
            <td v-if="!team" class="hidden px-2 py-1 whitespace-nowrap sm:table-cell">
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
                <button type="button" class="btn" :disabled="decide.pending.value" @click="answer(c.id, true)">Approve</button>
                <button type="button" class="btn btn-danger" :disabled="decide.pending.value" @click="answer(c.id, false)">Reject</button>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="claims?.length" class="mt-1 text-xs text-slate-500">
      Approving shows them their own results, lets them in to the team's hub, and lets them edit their name and class year.
    </p>
    <FormErrors :errors="decide.errors.value" class="mt-1" />
  </section>
</template>
