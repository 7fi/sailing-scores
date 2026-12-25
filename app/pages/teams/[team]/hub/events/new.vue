<script setup lang="ts">
const { data: hub, base } = useHub()
if (!hub.value.manager) throw createError({ statusCode: 403, statusMessage: "Only the team's managers can add events.", fatal: true })
useSeoMeta({ title: () => `New event · ${hub.value.team.schoolName}` })
</script>

<template>
  <section>
    <SectionHeading>New event</SectionHeading>
    <HubEventForm @saved="(id) => navigateTo(`${base}/events/${id}`)" @cancel="navigateTo(base)" />
  </section>
</template>
