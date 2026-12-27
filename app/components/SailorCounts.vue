<script setup lang="ts">
import type { SailorPartner, SailorVenue } from '~~/shared/types/api'
import { useSailorRankings } from '~/services/rankings'

/** Who a sailor has sailed with and where, most races first. Partners they're ranked with as a pair have that rank. */
const props = defineProps<{ slug: string; partners: SailorPartner[]; venues: SailorVenue[] }>()
const { data } = await useSailorRankings(() => props.slug)

/** Only worth saying what each partner was when the sailor has been both. */
const bothRoles = computed(() => new Set(props.partners.flatMap((p) => p.roles)).size > 1)
const partnerRows = computed(() =>
  props.partners.map((p) => ({
    name: p.name,
    races: p.races,
    to: `/profile/${p.slug}`,
    note: bothRoles.value ? `(${p.roles.join(' and ')})` : undefined,
    rank: data.value?.pairs.find((pair) => pair.partner.slug === p.slug)?.position,
  })),
)
const venueRows = computed(() => props.venues.map((v) => ({ ...v, to: `/venue/${v.slug}` })))
</script>

<template>
  <RaceCounts title="Partners" what="Sailor" :rows="partnerRows" />
  <RaceCounts title="Venues" what="Venue" :rows="venueRows" />
</template>
