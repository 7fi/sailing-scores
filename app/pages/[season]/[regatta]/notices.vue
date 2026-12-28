<script setup lang="ts">
import { linkParts } from '~~/shared/utils/chat'
import { regattaPreview } from '~~/shared/utils/linkPreview'
import { useRegattaNotices } from '~/services/regattas'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const regatta = computed(() => ({ season: String(route.params.season), slug: String(route.params.regatta) }))
const { data, error, refresh } = await useRegattaNotices(regatta)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Regatta not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `Notice board: ${data.value.regatta.name}` : 'Notice board') })
useLinkPreview(() => data.value && regattaPreview(data.value.regatta, 'Notice board'))

const final = computed(() => data.value?.regatta.status === 'final')
/** Amendments and protest times go up during racing. */
useLiveRefresh(() => refresh(), () => !final.value)

/** "PDF" or "PNG", so people know what a link opens. */
const fileType = (url: string) => /\.([a-z0-9]{2,4})$/i.exec(new URL(url).pathname)?.[1]?.toUpperCase()
</script>

<template>
  <div v-if="data">
    <RegattaHeader :regatta="data.regatta" />
    <p v-if="!data.notices.length" class="text-[13px] text-slate-600">
      {{ final ? 'No notices were posted for this regatta.' : 'No notices have been posted yet.' }}
    </p>
    <template v-else>
      <ul class="max-w-3xl divide-y divide-slate-200 text-[13px]">
        <li v-for="(n, i) in data.notices" :key="i" class="py-1.5">
          <div class="flex flex-wrap items-baseline gap-x-2">
            <a v-if="n.url" :href="n.url" target="_blank" rel="noopener" class="font-medium">{{ n.title }}</a>
            <span v-else class="font-medium text-slate-600">{{ n.title }}</span>
            <span v-if="n.races" class="text-xs text-slate-600">{{ n.races }}</span>
            <span class="text-xs text-slate-500">{{ n.url ? fileType(n.url) : 'File no longer on techscore' }}</span>
          </div>
          <p v-if="n.description" class="break-words whitespace-pre-line text-slate-600"><template v-for="(part, j) in linkParts(n.description)" :key="j"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a><template v-else>{{ part.text }}</template></template></p>
        </li>
      </ul>
      <p v-if="data.boardUrl" class="mt-2 text-[13px]">
        <a :href="data.boardUrl" target="_blank" rel="noopener">Notice board on techscore</a>
      </p>
    </template>
  </div>
</template>
