<script setup lang="ts">
definePageMeta({ middleware: 'admin' })
useSeoMeta({ title: 'Requests · Admin' })
</script>

<template>
  <div>
    <AdminTabs />
    <TeamRequests empty="Nobody is asking to manage a team." />
  </div>
</template>
