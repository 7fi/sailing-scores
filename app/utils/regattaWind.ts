import { addDays } from '~~/shared/utils/weekend'
import { windText, type WindSummary } from '~~/shared/utils/wind'

/** "Sat 8–12 kt SW · Sun 6 kt N" for each regatta day with data, or '' if none. */
export function regattaWindText(days: Map<string, WindSummary>, start: string, end: string): string {
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const w = days.get(d)
    const weekday = new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
    if (w) out.push(start === end ? windText(w) : `${weekday} ${windText(w)}`)
  }
  return out.join(' · ')
}
