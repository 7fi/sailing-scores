<script setup lang="ts">
/** On the log in and register pages: what happens to the sailors followed in this browser so far. */
const { sailors } = useKeptFollows()
const who = computed(() => (sailors.value.length === 1 ? 'The sailor' : `The ${sailors.value.length} sailors`))
</script>

<template>
  <p v-if="sailors.length" class="mt-3 text-[13px] text-slate-600">
    {{ who }} you follow in this browser will be added to your account.
  </p>
</template>
