<script setup lang="ts">
/**
 * Shown on a visitor's first page until they dismiss it; the choice is remembered in local
 * storage (see the privacy policy). Browser only, so the server-rendered page never flashes it.
 * It stays at the bottom of the screen and has its own place at the end of the page, so that it never hides the footer.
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
    class="sticky bottom-[var(--tabs,0px)] z-[1100] border-t border-slate-200 bg-surface"
  >
    <div class="mx-auto flex max-w-7xl items-center justify-between gap-x-4 px-3 py-1 text-[13px] text-slate-600">
      <p>We don't track you or show ads. <NuxtLink to="/privacy" @click="dismiss">Privacy policy</NuxtLink></p>
      <button type="button" class="btn relative py-0.5 before:absolute before:-inset-x-3 before:-inset-y-2 before:content-['']" @click="dismiss">OK</button>
    </div>
  </div>
</template>
