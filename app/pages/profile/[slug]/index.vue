<script setup lang="ts">
import { sailorPreview } from '~~/shared/utils/linkPreview'
import { useProfile } from '~/services/profiles'

const route = useRoute()
const { data, error, refresh } = await useProfile(() => String(route.params.slug))
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Profile not found', fatal: true })
// An account that has claimed a sailor lives at the sailor's address, and a merged sailor at the one kept.
// Not a permanent redirect: browsers remember those, and merges can be undone.
if (data.value && 'redirect' in data.value) await navigateTo(`/profile/${data.value.redirect}`, { replace: true, redirectCode: 302 })
// Yours, but you aren't linked to a sailor: only your own page shows it.
if (data.value && 'profile' in data.value && data.value.profile.kind === 'account') await navigateTo('/profile', { replace: true })
const profile = computed(() => (data.value && 'profile' in data.value ? data.value.profile : null))
useSeoMeta({ title: () => profile.value?.name ?? 'Profile' })
useLinkPreview(() => profile.value && sailorPreview(profile.value))
</script>

<template>
  <ProfileView v-if="profile" :profile="profile" @changed="refresh">
    <template v-if="profile.viewer.self" #actions>
      <NuxtLink to="/settings" class="btn hover:no-underline">Edit your details</NuxtLink>
    </template>
  </ProfileView>
</template>
