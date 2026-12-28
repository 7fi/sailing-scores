<script setup lang="ts">
/** One term on the page that explains scoring. Its name links to itself, so that it can be sent to someone. */
defineProps<{ id: string; name: string }>()
</script>

<template>
  <li :id="id" class="scroll-mt-14 rounded-sm target:bg-navy-50">
    <a :href="`#${id}`" class="font-semibold !text-slate-900">{{ name }}.</a> <slot />
  </li>
</template>
