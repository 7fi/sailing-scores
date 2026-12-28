<script setup lang="ts">
import type { CalendarFeed } from '~~/shared/types/api'
import { calendarFeed } from '~/services/profiles'

/** A button for getting your team's events into your own calendar. The address in it is private, so it's only made once someone asks. */
const open = ref(false)
const feed = ref<CalendarFeed>()
const action = useAction()
const load = (replace = false) => action.run(async () => (feed.value = await calendarFeed(replace)))
async function show() {
  open.value = true
  await load()
}
async function replace() {
  if (!confirm('Get a new address? Calendars you added with this one stop updating, and you add them again with the new one.')) return
  copied.value = false
  await load(true)
}

const NAME = 'Sailing'
const links = computed(() => {
  if (!feed.value) return []
  const { address } = feed.value
  // How calendar programs say "subscribe to this" rather than "download this".
  const subscribe = address.replace(/^https?:/, 'webcal:')
  const outlook = `calendar/0/addfromweb?url=${encodeURIComponent(address)}&name=${NAME}`
  return [
    { name: 'Apple Calendar', to: subscribe },
    { name: 'Google Calendar', to: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(subscribe)}` },
    { name: 'Outlook', to: `https://outlook.live.com/${outlook}` },
    { name: 'Outlook at school or work', to: `https://outlook.office.com/${outlook}` },
  ]
})

const what = computed(() => {
  const teams = feed.value?.teams ?? []
  const names = (list: typeof teams) => list.map((t) => t.schoolName).join(' and ')
  const [hub, others] = [teams.filter((t) => t.hub), teams.filter((t) => !t.hub)]
  return [
    hub.length && `It has the practices, events and regattas of ${names(hub)} that are for you.`,
    others.length && `It has the regattas of ${names(others)}. Practices and other events need the team's private pages, which are off.`,
    !teams.length && "It's empty for now: you're not on a team's roster this season. It fills in once you are.",
  ].filter(Boolean)
})

const copied = ref(false)
const box = useTemplateRef<HTMLInputElement>('box')
async function copy() {
  box.value?.select()
  // Not every browser lets a page copy. The address is then selected, to copy by hand.
  copied.value = await navigator.clipboard.writeText(feed.value!.address).then(() => true, () => false)
}
</script>

<template>
  <button type="button" class="btn" @click="show">Add to calendar</button>
  <AppDialog v-model="open" title="Add to your calendar">
    <p v-if="!feed && action.pending.value" class="text-[13px] text-slate-500" role="status">Loading…</p>
    <div v-if="feed" class="space-y-3 text-[13px] text-slate-700">
      <p v-for="line in what" :key="String(line)">{{ line }}</p>
      <ul class="flex flex-wrap gap-1.5">
        <li v-for="l in links" :key="l.name">
          <a :href="l.to" :target="l.to.startsWith('https') ? '_blank' : undefined" rel="noopener noreferrer" class="btn max-sm:h-9">{{ l.name }}</a>
        </li>
      </ul>
      <p>Google's and Outlook's phone apps can't add a calendar this way. Do it on a computer once, and it's on your phone too.</p>
      <div>
        <label for="calendar-address" class="field-label">For any other calendar: subscribe to this address</label>
        <div class="flex gap-1.5">
          <input id="calendar-address" ref="box" :value="feed.address" readonly class="input min-w-0 flex-1 max-sm:h-9" @focus="box?.select()" />
          <button type="button" class="btn max-sm:h-9" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</button>
        </div>
      </div>
      <p>
        Changes here take a while to get there: Google looks every several hours, sometimes only once a day. If a practice moves
        at the last minute, believe this site.
      </p>
      <p class="border-t border-slate-200 pt-2 text-slate-600">
        The address is only for you: whoever has it can see what's in your calendar. If someone else got it,
        <button type="button" class="btn-link" :disabled="action.pending.value" @click="replace">get a new one</button>.
      </p>
    </div>
    <FormErrors :errors="action.errors.value" class="mt-2" />
  </AppDialog>
</template>
