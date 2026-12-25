<script setup lang="ts">
const { data: hub, base } = useHub()
if (!hub.value.manager) throw createError({ statusCode: 403, statusMessage: "Only the team's managers can create channels.", fatal: true })
useSeoMeta({ title: () => `New channel · ${hub.value.team.schoolName}` })
</script>

<template>
  <section>
    <SectionHeading>New channel</SectionHeading>
    <HubChannelForm @saved="(id) => navigateTo(`${base}/chat/${id}`)" @cancel="navigateTo(`${base}/chat`)" />
  </section>
</template>
