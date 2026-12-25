<script setup lang="ts">
/** `large`: the home page's hero. `inputId` keeps ids unique when the page has a second box. */
const props = withDefaults(defineProps<{ initial?: string; autofocus?: boolean; large?: boolean; inputId?: string }>(), {
  initial: '',
  inputId: 'site-search',
})
const q = ref(props.initial ?? '')
watch(
  () => props.initial,
  (v) => (q.value = v ?? ''),
)

function submit() {
  const term = q.value.trim()
  if (term) navigateTo({ path: '/search', query: { criteria: term } })
}
</script>

<template>
  <form role="search" class="relative" @submit.prevent="submit">
    <label :for="inputId" class="sr-only">Search places, regattas, teams, sailors and venues</label>
    <svg
      class="pointer-events-none absolute top-1/2 -translate-y-1/2 text-slate-400"
      :class="large ? 'left-3 size-4.5' : 'left-2 size-3.5'"
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fill-rule="evenodd"
        d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.45 4.39l3.08 3.08a.75.75 0 1 1-1.06 1.06l-3.08-3.08A7 7 0 0 1 2 9Z"
        clip-rule="evenodd"
      />
    </svg>
    <input
      :id="inputId"
      v-model="q"
      type="search"
      :autofocus="autofocus"
      placeholder="Search places, regattas, teams, sailors…"
      :class="large ? 'py-2.5 pr-3 pl-10 text-base shadow-lg' : 'py-1 pr-2 pl-7 text-sm'"
      class="w-full rounded border border-slate-300 bg-surface text-slate-900 placeholder:text-slate-400 focus:border-navy-500 focus:ring-1 focus:ring-navy-500 focus:outline-none"
    />
  </form>
</template>
