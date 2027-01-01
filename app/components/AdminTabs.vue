<script setup lang="ts">
const me = useMe()
const tabs = computed(() => {
  const waiting = requestsWaiting(me.value)
  return [
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/requests', label: waiting ? `Requests (${waiting})` : 'Requests' },
    { to: '/admin/feedback', label: me.value.feedbackWaiting ? `Feedback (${me.value.feedbackWaiting})` : 'Feedback' },
    { to: '/admin/sailors', label: 'Sailors' },
    { to: '/admin/seasons', label: 'Seasons' },
    { to: '/admin/schedule', label: 'Schedule' },
  ]
})
</script>

<template>
  <div class="mb-3">
    <h1 class="text-xl font-bold tracking-tight">Admin</h1>
    <nav class="mt-2 flex gap-0.5 overflow-x-auto overflow-y-hidden border-b border-slate-200 whitespace-nowrap" aria-label="Admin pages">
      <NuxtLink
        v-for="t in tabs"
        :key="t.to"
        :to="t.to"
        class="-mb-px border-b-2 border-transparent px-2.5 py-1 text-[13px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:no-underline"
        active-class="!border-navy-700 !text-navy-900"
        >{{ t.label }}</NuxtLink
      >
    </nav>
  </div>
</template>
