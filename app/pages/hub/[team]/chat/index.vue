<script setup lang="ts">
/** On a phone this is the channel list, which the page around it draws. With room for both, it opens a channel beside that. */
const { data: hub, base } = useHub()
useSeoMeta({ title: () => `Chat · ${hub.value.team.schoolName}` })
const open = computed(() => hub.value.channels.filter((c) => c.canRead && !c.archived))
const phone = usePhone()
watch(phone, (small) => {
  const first = open.value.find(pointedOut) ?? open.value[0]
  if (small === false && first) navigateTo(`${base.value}/chat/${first.id}`, { replace: true })
})
</script>

<template>
  <div class="max-md:hidden" />
</template>
