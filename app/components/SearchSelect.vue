<script setup lang="ts" generic="K extends string | number">
import { rankMatches, type PickItem } from '~~/shared/utils/match'

/**
 * A text box that filters a long list as you type, in place of a <select> with hundreds of
 * options. Arrow keys move through the matches, Enter picks one, Escape closes the list.
 *
 * Bound with v-model, it shows the chosen item's name. With `resetOnPick` it empties after each
 * pick and only emits `pick`, for "add another" boxes. The list is drawn over the page (fixed
 * position) so tables that scroll sideways don't clip it.
 */
const props = withDefaults(
  defineProps<{
    items: PickItem<K>[]
    placeholder?: string
    /** Accessible name, when there's no <label for> pointing at `inputId`. */
    label?: string
    inputId?: string
    /** Allow going back to no choice: shows × and treats an emptied box as none. */
    clearable?: boolean
    resetOnPick?: boolean
    /** Listed first when nothing has been typed (the user's own teams). */
    suggested?: K[]
    required?: boolean
  }>(),
  { placeholder: 'Type to search…', label: undefined, inputId: undefined, suggested: () => [] },
)
const model = defineModel<K | null>({ default: null })
/** `search` is what was typed, for lists too long to load whole: put the matches in `items`. */
const emit = defineEmits<{ pick: [item: PickItem<K>]; search: [text: string] }>()

const uid = useId()
const id = computed(() => props.inputId ?? `${uid}-input`)
const listId = `${uid}-list`
const optionId = (i: number) => `${uid}-opt-${i}`

const input = ref<HTMLInputElement>()
const selected = computed(() => props.items.find((i) => i.value === model.value) ?? null)
const shownLabel = () => (props.resetOnPick ? '' : (selected.value?.label ?? ''))

const query = ref(shownLabel())
/** True once the user types, so focusing a filled box lists everything rather than one match. */
const typed = ref(false)
const open = ref(false)
const active = ref(0)

// Show the new choice when it changes from outside (a reset, or loaded details), unless the user is typing.
watch(selected, () => {
  if (!typed.value) query.value = shownLabel()
})

const results = computed(() => {
  if (typed.value) return rankMatches(props.items, query.value)
  if (!props.suggested.length) return props.items
  const first = new Set(props.suggested)
  return [...props.items.filter((i) => first.has(i.value)), ...props.items.filter((i) => !first.has(i.value))]
})

// ------------------------------------------------------------ position
const place = ref<Record<string, string>>({})
function position() {
  const r = input.value?.getBoundingClientRect()
  if (!r) return
  // A phone's keyboard covers the bottom of the page without making the window any shorter.
  const view = window.visualViewport
  const page = document.documentElement.clientHeight
  const bottom = view ? Math.min(page, view.offsetTop + view.height) : page
  const below = bottom - r.bottom
  const maxWidth = window.innerWidth - r.left - 8
  const style: Record<string, string> = {
    left: `${r.left}px`,
    minWidth: `${Math.min(Math.max(r.width, 224), maxWidth)}px`,
    maxWidth: `${maxWidth}px`,
  }
  if (below < 200 && r.top > below) style.bottom = `${page - r.top + 2}px`
  else style.top = `${r.bottom + 2}px`
  style.maxHeight = `${Math.min(256, Math.max(below, r.top) - 12)}px`
  place.value = style
}
watch(open, (isOpen) => {
  const method = isOpen ? 'addEventListener' : 'removeEventListener'
  window[method]('scroll', position, { capture: true, passive: true } as AddEventListenerOptions)
  window[method]('resize', position)
  window.visualViewport?.[method]('resize', position)
  if (isOpen) position()
})
onBeforeUnmount(() => (open.value = false))

// ------------------------------------------------------------ behaviour
function show() {
  open.value = true
  active.value = 0
}
function close() {
  open.value = false
  typed.value = false
}
function onFocus() {
  input.value?.select()
  show()
}
function onInput() {
  typed.value = true
  emit('search', query.value)
  show()
}
function onBlur() {
  if (props.clearable && typed.value && !query.value.trim()) model.value = null
  close()
  query.value = shownLabel()
}
function pick(item: PickItem<K>) {
  if (!props.resetOnPick) model.value = item.value
  emit('pick', item)
  close()
  // The parent's v-model updates on its next render, so don't read `selected` here.
  query.value = props.resetOnPick ? '' : item.label
}
function clear() {
  model.value = null
  query.value = ''
  input.value?.focus()
}
function move(by: number) {
  if (!open.value) return show()
  const n = results.value.length
  if (!n) return
  active.value = (active.value + by + n) % n
  nextTick(() => document.getElementById(optionId(active.value))?.scrollIntoView({ block: 'nearest' }))
}
function onEnter(e: KeyboardEvent) {
  if (!open.value) return // let the form submit
  e.preventDefault()
  const item = results.value[active.value]
  if (item) pick(item)
}
function onEscape(e: KeyboardEvent) {
  if (!open.value) return
  e.preventDefault()
  close()
  query.value = shownLabel()
}
</script>

<template>
  <div class="relative">
    <input
      :id="id"
      ref="input"
      v-model="query"
      type="text"
      role="combobox"
      autocomplete="off"
      autocapitalize="off"
      autocorrect="off"
      enterkeyhint="done"
      spellcheck="false"
      aria-autocomplete="list"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="open && results.length ? optionId(active) : undefined"
      :placeholder="placeholder"
      :required="required && model === null"
      class="input w-full max-sm:h-9 max-sm:text-base"
      :class="clearable && selected ? 'pr-6' : ''"
      @focus="onFocus"
      @click="open || show()"
      @input="onInput"
      @blur="onBlur"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter="onEnter"
      @keydown.esc="onEscape"
    />
    <button
      v-if="clearable && selected"
      type="button"
      tabindex="-1"
      class="absolute top-1/2 right-1 -translate-y-1/2 px-1 text-slate-400 hover:text-red-700"
      :aria-label="`Clear ${selected.label}`"
      @mousedown.prevent
      @click="clear"
    >
      ×
    </button>
    <Teleport to="body">
      <ul
        v-if="open"
        :id="listId"
        role="listbox"
        :aria-label="label"
        class="fixed z-50 overflow-y-auto rounded border border-slate-300 bg-surface py-0.5 text-[13px] leading-5 shadow-md"
        :style="place"
      >
        <li
          v-for="(item, i) in results"
          :id="optionId(i)"
          :key="item.value"
          role="option"
          :aria-selected="i === active"
          class="flex cursor-pointer items-center gap-1.5 px-2 py-0.5 max-sm:py-1.5"
          :class="[i === active ? 'bg-navy-50' : '', item.value === model && !resetOnPick ? 'font-medium' : '']"
          @mousedown.prevent="pick(item)"
          @mousemove="active = i"
        >
          <TeamBurgee v-if="item.burgee" :slug="item.burgee" size="xs" />
          <span class="truncate">{{ item.label }}</span>
          <span v-if="item.detail" class="ml-auto shrink-0 pl-3 text-xs text-slate-500">{{ item.detail }}</span>
        </li>
        <li v-if="!results.length" class="px-2 py-0.5 text-slate-500">No matches</li>
      </ul>
    </Teleport>
  </div>
</template>
