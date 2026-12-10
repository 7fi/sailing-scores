<script setup lang="ts">
import type { PublicProfile } from '~~/shared/types/api'

const route = useRoute()
const { data, error, refresh } = await useFetch<{ profile: PublicProfile } | { redirect: string }>(
  () => `/api/profiles/${route.params.slug}`,
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Profile not found', fatal: true })
// An account that has claimed a sailor lives at the sailor's address.
if (data.value && 'redirect' in data.value) await navigateTo(`/profile/${data.value.redirect}`, { replace: true, redirectCode: 301 })
const profile = computed(() => (data.value && 'profile' in data.value ? data.value.profile : null))
useSeoMeta({ title: () => profile.value?.name ?? 'Profile' })
</script>

<template>
  <ProfileView v-if="profile" :profile="profile" @changed="refresh">
    <template v-if="profile.viewer.self" #actions>
      <NuxtLink to="/profile" class="btn hover:no-underline">Edit your profile</NuxtLink>
    </template>
  </ProfileView>
</template>
