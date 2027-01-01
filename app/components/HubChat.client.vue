<script setup lang="ts">
import type { HubMessage, HubMessagePage } from '~~/shared/types/hub'
import { catchUp, chatLines, linkParts, putMessage } from '~~/shared/utils/chat'
import { dayLabel } from '~~/shared/utils/format'
import { addDays } from '~~/shared/utils/weekend'
import { MESSAGE_MAX } from '~~/shared/validation/constants'
import { deleteMessage, editMessage, fetchMessages, sendMessage } from '~/services/hub'

/**
 * One channel's messages and the box to write in. New messages, edits and deletions arrive live.
 * Only drawn in the browser, so times are in the reader's own time zone. Give it a height.
 */
const props = defineProps<{ channelId: number; readonly?: boolean }>()
const { data: hub, team, markRead, onUpdate } = useHub()
const me = useMe()

const page = shallowRef<HubMessagePage>({ messages: [], more: false })
const loaded = ref(false)
const failed = ref(false)

// ---------------------------------------------------------------- scrolling
const list = ref<HTMLElement>()
/** Messages arrived while reading further up. */
const newBelow = ref(false)
const atBottom = () => !list.value || list.value.scrollHeight - list.value.scrollTop - list.value.clientHeight < 60
async function toBottom() {
  await nextTick()
  if (list.value) list.value.scrollTop = list.value.scrollHeight
  newBelow.value = false
}
function onScroll() {
  if (newBelow.value && atBottom()) newBelow.value = false
}

// ---------------------------------------------------------------- loading
async function load() {
  try {
    const latest = await fetchMessages(team.value, props.channelId)
    const follow = !loaded.value || atBottom()
    page.value = catchUp(page.value, latest)
    loaded.value = true
    failed.value = false
    if (follow) await toBottom()
    readAll()
  } catch {
    // Coming back online tries again (the stream's `ready`).
    failed.value = !loaded.value
  }
}
const older = useAction()
async function loadOlder() {
  const first = page.value.messages[0]
  if (!first || !list.value) return
  await older.run(async () => {
    const before = await fetchMessages(team.value, props.channelId, first.id)
    const fromEnd = list.value!.scrollHeight - list.value!.scrollTop
    page.value = { messages: [...before.messages, ...page.value.messages], more: before.more }
    await nextTick()
    // Stay on the message being read.
    list.value!.scrollTop = list.value!.scrollHeight - fromEnd
  })
}
onMounted(load)

async function put(message: HubMessage, follow: boolean) {
  page.value = { ...page.value, messages: putMessage(page.value.messages, message) }
  if (follow) await toBottom()
}
onUpdate((e) => {
  if (e.type === 'ready') load()
  if (e.type !== 'message' || e.message.channelId !== props.channelId || !loaded.value) return
  // An edit to a message further back than what's loaded has nothing to change here.
  if (e.change !== 'new' && !page.value.messages.some((m) => m.id === e.message.id)) return
  const follow = atBottom()
  if (e.change === 'new') arrived(e.message)
  put(e.message, follow)
  if (e.change === 'new' && !follow) newBelow.value = true
})

// ---------------------------------------------------------------- reading
/** Mark the channel read, if someone is looking. */
function readAll() {
  if (document.visibilityState === 'visible') clearNotification(props.channelId).catch(() => {})
  const last = page.value.messages.at(-1)
  if (last && loaded.value && document.visibilityState === 'visible' && unread.value) markRead(props.channelId, last.id)
}
const unread = computed(() => hub.value.channels.find((c) => c.id === props.channelId)?.unread ?? 0)
watch(unread, (n) => n && nextTick(readAll))
onMounted(() => document.addEventListener('visibilitychange', readAll))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', readAll))

// ---------------------------------------------------------------- writing
const draft = ref('')
/** Messages on their way, shown at once below the rest. Their ids are negative until the server gives them one. */
const outgoing = ref<{ message: HubMessage; failed: string | null }[]>([])
let nextId = -1
const dropOutgoing = (id: number) => (outgoing.value = outgoing.value.filter((o) => o.message.id !== id))
let queue = Promise.resolve()
/** They go out one at a time, so they arrive in the order they were written. */
function send(body: string) {
  const user = me.value.user
  if (!body || !user) return
  const message: HubMessage = {
    id: nextId--,
    channelId: props.channelId,
    author: { userId: user.id, name: user.name, slug: me.value.sailor?.slug ?? null },
    body,
    createdAt: new Date().toISOString(),
    editedAt: null,
    deleted: false,
  }
  outgoing.value = [...outgoing.value, { message, failed: null }]
  toBottom()
  // Leaving the page doesn't stop what was already sent, so don't read the team from the route later.
  const slug = team.value
  queue = queue.then(async () => {
    try {
      const saved = await sendMessage(slug, message.channelId, body)
      const follow = atBottom()
      dropOutgoing(message.id)
      await put(saved, follow)
    } catch (e) {
      dropOutgoing(message.id)
      // The server says why (an archived channel); without an answer, "Not sent" is all there is to say.
      const reason = (e as { data?: unknown }).data ? apiErrors(e)[0]! : ''
      outgoing.value = [...outgoing.value, { message, failed: reason }]
    }
  })
}
function sendDraft() {
  const body = draft.value.trim()
  draft.value = ''
  send(body)
}
function sendAgain(m: HubMessage) {
  dropOutgoing(m.id)
  send(m.body)
}
/** The stream can deliver a message before the reply to sending it: don't show it twice meanwhile. */
function arrived(m: HubMessage) {
  const first = outgoing.value.find((o) => o.failed === null)
  if (first && mine(m) && first.message.body === m.body) dropOutgoing(first.message.id)
}
const failures = computed(() => new Map(outgoing.value.flatMap((o) => (o.failed === null ? [] : [[o.message.id, o.failed] as const]))))

/** Enter runs `action`; Shift+Enter is a new line. Enter that picks a suggestion (e.g. Japanese input) is left alone. */
function onEnter(e: KeyboardEvent, action: () => void) {
  if (e.shiftKey || e.isComposing) return
  e.preventDefault()
  action()
}

const editing = ref<{ id: number; body: string } | null>(null)
const vFocus = { mounted: (el: HTMLElement) => el.focus() }
const changing = useAction()
async function saveEdit(m: HubMessage) {
  const body = editing.value?.body.trim()
  if (!body) return
  if (body === m.body) return void (editing.value = null)
  await changing.run(async () => {
    await put(await editMessage(team.value, m, body), false)
    editing.value = null
  })
}
async function remove(m: HubMessage) {
  if (!confirm('Delete this message?')) return
  await changing.run(async () => put(await deleteMessage(team.value, m), false))
}
const mine = (m: HubMessage) => m.author?.userId === me.value.user?.id
/** Touch screens have no hover: tapping a message shows its buttons. */
const tapped = ref<number | null>(null)

// ---------------------------------------------------------------- dates
const dayFormat = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const dayOf = (iso: string) => dayFormat.format(new Date(iso))
const lines = computed(() => chatLines([...page.value.messages, ...outgoing.value.map((o) => o.message)], dayOf))
function dayName(day: string) {
  const today = dayFormat.format(new Date())
  if (day === today) return 'Today'
  if (day === addDays(today, -1)) return 'Yesterday'
  return dayLabel(day) + (day.slice(0, 4) === today.slice(0, 4) ? '' : `, ${day.slice(0, 4)}`)
}
</script>

<template>
  <div class="relative flex min-h-64 flex-col rounded border border-slate-200 bg-surface text-[13px] leading-5">
    <div ref="list" class="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1.5" @scroll.passive="onScroll">
      <p v-if="failed" class="px-2.5 text-red-700">Could not load the messages. <button type="button" class="btn-link" @click="load">Try again</button></p>
      <p v-else-if="!loaded" class="px-2.5 text-slate-500">Loading…</p>
      <p v-else-if="!lines.length" class="px-2.5 text-slate-500">No messages yet.</p>
      <div v-if="page.more" class="px-2.5">
        <button type="button" class="btn-link" :disabled="older.pending.value" @click="loadOlder">Earlier messages</button>
        <FormErrors :errors="older.errors.value" />
      </div>
      <ol role="log" aria-label="Messages">
        <template v-for="{ message: m, day, heading } in lines" :key="m.id">
          <li v-if="day" class="mt-2 mb-1 flex items-center gap-2 px-2.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase first:mt-0">
            {{ dayName(day) }}<span class="h-px flex-1 bg-slate-200" aria-hidden="true" />
          </li>
          <li class="group relative px-2.5 hover:bg-slate-50" :class="{ 'mt-1.5': heading && !day }" @click="tapped = m.id">
            <p v-if="heading">
              <NuxtLink v-if="m.author?.slug" :to="`/profile/${m.author.slug}`" class="font-semibold text-slate-900">{{ m.author.name }}</NuxtLink>
              <span v-else class="font-semibold">{{ m.author?.name ?? 'Deleted account' }}</span>
              <time :datetime="m.createdAt" class="ml-1.5 text-xs text-slate-500">{{ timeFormat.format(new Date(m.createdAt)).toLowerCase() }}</time>
            </p>
            <p v-if="m.deleted" class="text-slate-400 italic">Message deleted</p>
            <form v-else-if="editing?.id === m.id" class="py-0.5" @submit.prevent="saveEdit(m)">
              <textarea
                v-model="editing.body"
                v-focus
                rows="2"
                :maxlength="MESSAGE_MAX"
                aria-label="Edit message"
                class="input field-sizing-content max-h-40 w-full pointer-coarse:text-base"
                @keydown.enter="(e) => onEnter(e, () => saveEdit(m))"
                @keydown.esc="editing = null"
              />
              <div class="flex gap-1.5">
                <button type="submit" class="btn" :disabled="changing.pending.value">Save</button>
                <button type="button" class="btn" @click="editing = null">Cancel</button>
              </div>
            </form>
            <template v-else>
              <!-- On one line: spaces between the parts would show. -->
              <p class="break-words whitespace-pre-wrap" :class="{ 'opacity-60': m.id < 0 }"><template v-for="(part, i) in linkParts(m.body)" :key="i"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a><template v-else>{{ part.text }}</template></template><span v-if="m.editedAt" class="ml-1 text-xs text-slate-400">(edited)</span></p>
              <p v-if="failures.has(m.id)" class="text-xs text-red-700">
                Not sent. {{ failures.get(m.id) }}
                <button type="button" class="btn-link ml-1 !text-xs" @click="sendAgain(m)">Try again</button>
                <button type="button" class="btn-link ml-1 !text-xs" @click="dropOutgoing(m.id)">Discard</button>
              </p>
              <div
                v-if="m.id > 0 && (mine(m) || hub.manager)"
                class="absolute -top-2 right-2 gap-2 rounded border border-slate-200 bg-surface px-1.5 group-focus-within:flex group-hover:flex"
                :class="tapped === m.id ? 'flex' : 'hidden'"
              >
                <button v-if="mine(m) && !readonly" type="button" class="btn-link" @click="editing = { id: m.id, body: m.body }">Edit</button>
                <button type="button" class="btn-link" :disabled="changing.pending.value" @click="remove(m)">Delete</button>
              </div>
            </template>
          </li>
        </template>
      </ol>
    </div>
    <button v-if="newBelow" type="button" class="btn absolute bottom-14 left-1/2 -translate-x-1/2 shadow" @click="toBottom">New messages ↓</button>
    <div class="border-t border-slate-200 p-1.5">
      <FormErrors :errors="changing.errors.value" class="mb-1" />
      <p v-if="readonly" class="px-1 text-slate-500">This channel is archived, so nobody can write in it.</p>
      <form v-else class="flex items-end gap-1.5" @submit.prevent="sendDraft">
        <textarea
          v-model="draft"
          rows="1"
          :maxlength="MESSAGE_MAX"
          placeholder="Write a message…"
          aria-label="Message"
          class="input field-sizing-content max-h-40 min-w-0 flex-1 resize-none pointer-coarse:text-base"
          @keydown.enter="(e) => onEnter(e, sendDraft)"
        />
        <button type="submit" class="btn btn-primary" :disabled="!draft.trim()">Send</button>
      </form>
    </div>
  </div>
</template>
