<script setup lang="ts">
import type { FollowedEntry } from '~~/shared/types/api'

/** The home page's "Sailors you follow". `entries` is null until the browser's own list has been looked up. */
defineProps<{ entries: FollowedEntry[] | null; failed?: boolean }>()
defineEmits<{ retry: [] }>()
const { sailors } = useFollows()
</script>

<template>
  <section>
    <SectionHeading>
      Sailors you follow
      <NuxtLink v-if="!entries || sailors.length" to="/following" class="ml-auto font-medium normal-case">All</NuxtLink>
    </SectionHeading>
    <p v-if="!entries" class="text-[13px] text-slate-500" role="status">
      <template v-if="failed">
        Couldn't load their regattas.
        <button type="button" class="btn-link" @click="$emit('retry')">Try again</button>
      </template>
      <template v-else>Loading…</template>
    </p>
    <FollowedEntryList v-else-if="entries.length" :entries="entries" note-unposted />
    <p v-else class="text-[13px] text-slate-500">
      <template v-if="sailors.length">The sailors you follow haven't sailed a regatta yet.</template>
      <template v-else>
        Follow sailors from their profiles (find them with the search or on a team's roster) and their latest regattas show up
        here.
      </template>
    </p>
  </section>
</template>
