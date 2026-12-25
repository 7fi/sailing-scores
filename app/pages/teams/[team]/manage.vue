<script setup lang="ts">
/** The manage page's old address. */
definePageMeta({
  middleware: (to) => navigateTo({ path: `/hub/${to.params.team}/manage`, query: to.query }, { replace: true, redirectCode: 301 }),
})
</script>

<template>
  <div />
</template>
