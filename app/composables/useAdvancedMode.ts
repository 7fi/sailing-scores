/**
 * Advanced mode ("Advanced stats" on the site): shows the graphs and numbers most people don't need. Off until the visitor turns it on, and
 * remembered for a year in the `advanced` cookie, so that the server renders the right page (like useTheme).
 */
export function useAdvancedMode() {
  const cookie = useCookie<'on' | null>('advanced', { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  const state = useState('advanced', () => cookie.value === 'on')
  return computed({
    get: () => state.value,
    set: (on) => {
      state.value = on
      cookie.value = on ? 'on' : null
      if (on) countUse('turned on advanced stats')
    },
  })
}
