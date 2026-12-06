<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)
useSeoMeta({ title: () => (notFound.value ? 'Not found' : 'Error') })
</script>

<template>
  <NuxtLayout>
    <div class="py-10 text-center">
      <p class="text-sm font-semibold text-navy-500">{{ error.statusCode }}</p>
      <h1 class="mt-1 text-xl font-bold tracking-tight">
        {{ notFound ? 'Page not found' : 'Something went wrong' }}
      </h1>
      <p class="mt-2 text-slate-600">{{ notFound ? error.statusMessage || "We couldn't find that page." : error.message }}</p>
      <button
        type="button"
        class="mt-4 rounded bg-navy-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-navy-900"
        @click="clearError({ redirect: '/' })"
      >
        Back to regattas
      </button>
    </div>
  </NuxtLayout>
</template>
