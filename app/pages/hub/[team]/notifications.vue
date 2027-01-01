<script setup lang="ts">
/** What this user hears about. The same settings are on their profile; here they're a tap away from the hub. */
const { data: hub } = useHub()
useSeoMeta({ title: () => `Notifications · ${hub.value.team.schoolName}` })
</script>

<template>
  <NotificationSettings class="max-w-xl" />
</template>
