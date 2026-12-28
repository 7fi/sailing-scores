<script setup lang="ts">
/** To the page that puts a sailor next to another: you, if you have a sailing record, or someone picked there. */
const props = defineProps<{ slug: string }>()
const me = useMe()
const withMe = computed(() => !!me.value.sailor && me.value.sailor.slug !== props.slug)
</script>

<template>
  <NuxtLink :to="withMe ? `/compare/${me.sailor!.slug}/${slug}` : `/compare/${slug}`" class="btn hover:no-underline">{{ withMe ? 'Compare with me' : 'Compare' }}</NuxtLink>
</template>
