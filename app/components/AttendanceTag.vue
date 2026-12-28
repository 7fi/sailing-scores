<script setup lang="ts">
import type { AttendanceMark } from '~~/shared/types/hub'
import { attendanceMarks } from '~/utils/labels'

/** One practice in a row of small marks. `about` goes before the mark in its tooltip: "Mon Oct 5". */
defineProps<{ mark: AttendanceMark; about?: string }>()
const LOOKS: Record<AttendanceMark, { sign: string; style: string }> = {
  there: { sign: '✓', style: 'bg-emerald-100 text-emerald-800' },
  late: { sign: 'L', style: 'bg-amber-100 text-amber-800' },
  missed: { sign: '×', style: 'bg-red-50 text-red-700' },
  excused: { sign: 'E', style: 'bg-slate-100 text-slate-600' },
}
</script>

<template>
  <span
    class="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-[11px] leading-none font-semibold"
    :class="LOOKS[mark].style"
    :title="[about, attendanceMarks[mark].toLowerCase()].filter(Boolean).join(': ')"
    ><span aria-hidden="true">{{ LOOKS[mark].sign }}</span
    ><span class="sr-only">{{ attendanceMarks[mark] }}</span></span
  >
</template>
