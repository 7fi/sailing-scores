<script setup lang="ts">
import type { CoachNotes } from '~~/shared/types/api'
import { COACH_NOTE_MAX } from '~~/shared/validation/constants'
import { saveNote } from '~/services/notes'

/** Writing a private note on a sailor, or changing one. */
const props = defineProps<{ team: string; page: CoachNotes; note?: CoachNotes['notes'][number] }>()
const emit = defineEmits<{ saved: []; cancel: [] }>()

const blank = () => ({ date: props.page.today, body: '', shared: false })
const form = reactive(props.note ? { date: props.note.date, body: props.note.body, shared: props.note.shared } : blank())
const save = useAction()
async function submit() {
  if (!(await save.run(() => saveNote(props.team, props.page.sailor.slug, props.note?.id ?? null, form)))) return
  Object.assign(form, blank())
  emit('saved')
}
const names = computed(() => props.page.coaches.join(', '))
</script>

<template>
  <form class="space-y-1.5" @submit.prevent="submit">
    <textarea
      v-model="form.body"
      :rows="note ? 6 : 4"
      required
      :maxlength="COACH_NOTE_MAX"
      :aria-label="note ? 'Note' : 'New note'"
      class="input block w-full leading-5 max-sm:text-base"
    />
    <label class="flex items-start gap-1.5 text-[13px] leading-5">
      <input v-model="form.shared" type="checkbox" class="mt-1" />
      <span class="min-w-0 wrap-anywhere">
        Share with this team's coaches
        <span class="block text-xs text-slate-500">{{ names ? `${names}, and any coach added later` : 'Nobody else is a coach here yet. Any coach added later could read it.' }}</span>
      </span>
    </label>
    <div class="flex flex-wrap items-center gap-1.5">
      <input v-model="form.date" type="date" required aria-label="Date" class="input max-sm:h-9" />
      <button type="submit" class="btn btn-primary max-sm:h-9" :disabled="save.pending.value">{{ note ? 'Save' : 'Add note' }}</button>
      <button v-if="note" type="button" class="btn max-sm:h-9" @click="emit('cancel')">Cancel</button>
    </div>
    <FormErrors :errors="save.errors.value" />
  </form>
</template>
