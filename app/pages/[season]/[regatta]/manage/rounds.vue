<script setup lang="ts">
/** Who races whom in a team racing regatta: its rounds, in order, and a form for adding one. */
const { data, base, locked } = useManageRegatta()
if (!data.value.access.score) await navigateTo(`${base.value}/manage/rp`, { replace: true })

const rounds = computed(() => {
  const { rounds, races } = data.value.teamRacing!
  const list = rounds.map((round, i) => ({ round, races: races.filter((r) => r.round === i) }))
  const waiting = (i: number) => !!list[i] && !list[i].races.some((r) => r.result)
  // Only rounds that haven't started can change places.
  return list.map((r, i) => ({ ...r, up: waiting(i) && waiting(i - 1), down: waiting(i) && waiting(i + 1) }))
})
</script>

<template>
  <div v-if="data.access.score && data.teamRacing">
    <p v-if="data.entries.length < 2 && !locked" class="text-[13px] text-slate-600">
      Add teams on the <NuxtLink :to="`${base}/manage`">Details</NuxtLink> tab before making rounds.
    </p>
    <div v-else class="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <section class="min-w-0">
        <SectionHeading>Rounds</SectionHeading>
        <div v-if="rounds.length" class="space-y-2">
          <TeamRoundCard v-for="r in rounds" :key="r.round.id" :round="r.round" :races="r.races" :can-move-up="r.up" :can-move-down="r.down" />
        </div>
        <p v-else class="text-[13px] text-slate-500">No rounds yet.</p>
      </section>
      <section v-if="!locked" class="min-w-0">
        <SectionHeading>Add a round</SectionHeading>
        <TeamRoundForm />
      </section>
    </div>
  </div>
</template>
