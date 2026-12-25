<script setup lang="ts">
/**
 * Shown on a visitor's first page until they dismiss it; the choice is remembered in local
 * storage (see the privacy policy). Browser only, so the server-rendered page never flashes it.
 */
const KEY = 'privacy-notice-seen'
const open = ref(false)
onMounted(() => {
  try {
    open.value = localStorage.getItem(KEY) !== '1'
  } catch {
    open.value = true
  }
})
function dismiss() {
  open.value = false
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // Private mode: the notice shows again next visit.
  }
}
</script>

<template>
  <div
    v-if="open"
    role="region"
    aria-label="Privacy notice"
    class="fixed inset-x-0 bottom-0 z-[1100] border-t border-slate-200 bg-surface/95 shadow-[0_-2px_8px_rgba(15,33,64,0.08)] backdrop-blur"
  >
    <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-[13px] text-slate-700">
      <p class="min-w-0 flex-1 basis-72">
        We use cookies only to keep you logged in and remember dark mode, and no tracking. Weather and maps load from Open-Meteo and Esri. Read
        the <NuxtLink to="/privacy">privacy policy</NuxtLink> to see what we store and who can see it.
      </p>
      <button type="button" class="btn btn-primary" @click="dismiss">OK</button>
    </div>
  </div>
</template>
