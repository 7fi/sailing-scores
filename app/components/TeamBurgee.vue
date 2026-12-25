<script setup lang="ts">
/** A team's burgee image, served from /burgees/{slug} (falls back to a plain pennant). */
withDefaults(defineProps<{ slug: string; size?: 'xs' | 'sm' | 'md' | 'lg'; label?: string }>(), {
  size: 'sm',
  label: undefined,
})

// Burgees are 3:2. Width/height attributes reserve space before the image loads.
const dims = { xs: [16, 11], sm: [20, 13], md: [32, 21], lg: [56, 37] } as const
</script>

<template>
  <img
    :src="`/burgees/${slug}`"
    :width="dims[size][0]"
    :height="dims[size][1]"
    :alt="label ?? ''"
    class="burgee inline-block shrink-0 object-contain align-middle"
    loading="lazy"
    decoding="async"
  />
</template>
