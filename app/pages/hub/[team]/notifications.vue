<script setup lang="ts">
/** What this user hears about. It's in their settings too; here it's a tap away from the hub. */
const { data: hub } = useHub()
useSeoMeta({ title: () => `Notifications · ${hub.value.team.schoolName}` })
</script>

<template>
  <div class="max-w-xl space-y-4">
    <NotificationSettings />
    <p class="text-ui text-slate-600">Your name, password and account are in your <NuxtLink to="/settings">settings</NuxtLink>.</p>
  </div>
</template>
