<script setup lang="ts">
/** Where the installed hub starts: your team's hub, or a choice if you're on several teams. */
definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'Team hub' })
useHubApp()

const me = useMe()
const teams = computed(() => myTeams(me.value))
if (teams.value.length === 1) await navigateTo(teams.value[0]!.to, { replace: true })
</script>

<template>
  <div>
    <h1 class="mb-2 text-xl font-bold tracking-tight">Team hub</h1>
    <ul v-if="teams.length" class="space-y-1.5">
      <li v-for="t in teams" :key="t.slug">
        <NuxtLink :to="t.to" class="inline-flex items-center gap-2 text-sm"><TeamBurgee :slug="t.slug" size="sm" />{{ t.schoolName }}</NuxtLink>
      </li>
    </ul>
    <p v-else class="max-w-prose text-[13px] text-slate-600">
      Your team's chat, practices and lineups open here once a coach has turned on the team's hub and your sailing record is linked to your
      account. <NuxtLink to="/profile">Go to your profile</NuxtLink> to link it.
    </p>
  </div>
</template>
