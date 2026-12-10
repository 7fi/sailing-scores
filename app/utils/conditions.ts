import type { Conditions } from '~/services/weather'
import { compass } from '~~/shared/utils/wind'

/** "12 kt SW, g18": gusts only when they're more than 2 kt over the speed. */
export function windNowText(c: Conditions | null | undefined): string {
  if (!c) return ''
  const speed = Math.round(c.windSpeed)
  const dir = c.windDirection != null && speed > 0 ? ` ${compass(c.windDirection)}` : ''
  const gust = c.windGusts != null && c.windGusts > c.windSpeed + 2 ? `, g${Math.round(c.windGusts)}` : ''
  return `${speed} kt${dir}${gust}`
}

/** "54°" */
export const temperatureText = (c: Conditions | null | undefined) => (c?.temperature == null ? '' : `${Math.round(c.temperature)}°`)
