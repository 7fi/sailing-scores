<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)
const forbidden = computed(() => props.error.statusCode === 403)
const heading = computed(() => (notFound.value ? 'Page not found' : forbidden.value ? 'Not allowed' : 'Something went wrong'))
useSeoMeta({ title: () => (notFound.value ? 'Not found' : forbidden.value ? 'Not allowed' : 'Error') })
</script>

<template>
  <NuxtLayout>
    <div class="py-10 text-center">
      <p class="text-sm font-semibold text-navy-500">{{ error.statusCode }}</p>
      <h1 class="mt-1 text-xl font-bold tracking-tight">{{ heading }}</h1>
      <p class="mt-2 text-slate-600">
        {{ notFound ? error.statusMessage || "We couldn't find that page." : error.statusMessage || error.message }}
      </p>
      <button
        type="button"
        class="mt-4 rounded bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-strong"
        @click="clearError({ redirect: '/' })"
      >
        Back to regattas
      </button>
      <!-- Somebody who isn't allowed in has nothing to report. -->
      <p v-if="!forbidden" class="mt-3 text-[13px] text-slate-600">
        {{ notFound ? 'Followed a link here?' : 'Does it keep happening?' }} <NuxtLink to="/contact">Tell us about it</NuxtLink>
      </p>
    </div>
  </NuxtLayout>
</template>
