<script setup lang="ts">
/** Something to look at or fill in over the page, which stays where it was. Closes with Close, Esc or a tap outside. */
defineProps<{ title: string }>()
const open = defineModel<boolean>({ required: true })
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
watch(open, (value) => {
  if (value) dialog.value?.showModal()
  else dialog.value?.close()
}, { flush: 'post' })
</script>

<template>
  <dialog
    ref="dialog"
    class="m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto overscroll-contain rounded border border-slate-300 bg-page p-0 text-slate-900 backdrop:bg-black/40"
    :aria-label="title"
    @close="open = false"
    @click.self="open = false"
  >
    <div v-if="open" class="px-3 pb-3">
      <div class="sticky top-0 z-10 -mx-3 mb-1 flex items-center gap-2 bg-page px-3 py-2">
        <h2 class="min-w-0 flex-1 text-base font-semibold"><slot name="title">{{ title }}</slot></h2>
        <button type="button" class="btn max-sm:h-11 max-sm:px-4" @click="open = false">Close</button>
      </div>
      <slot />
    </div>
  </dialog>
</template>
