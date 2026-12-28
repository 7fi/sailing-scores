<script setup lang="ts">
/** A part of the page that explains scoring, with a heading that links to it. */
defineProps<{ id: string; title: string }>()
</script>

<template>
  <section :id="id" class="scroll-mt-14">
    <h2 class="mb-1 text-base font-semibold"><a :href="`#${id}`" class="!text-slate-900">{{ title }}</a></h2>
    <slot />
  </section>
</template>
