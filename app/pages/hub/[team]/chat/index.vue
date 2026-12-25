<script setup lang="ts">
/** Opens a channel with something unread, else the first one. */
const { data: hub, base } = useHub()
useSeoMeta({ title: () => `Chat · ${hub.value.team.schoolName}` })
const open = hub.value.channels.filter((c) => c.canRead && !c.archived)
const first = open.find((c) => c.unread) ?? open[0]
if (first) await navigateTo(`${base.value}/chat/${first.id}`, { replace: true })
</script>

<template>
  <p class="text-[13px] text-slate-500">No channels yet.</p>
</template>
