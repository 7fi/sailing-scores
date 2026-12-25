/**
 * Light or dark mode, remembered for a year in the `theme` cookie. A cookie rather than local
 * storage so the server renders the right theme and the page never flashes the other one.
 * Light until the visitor switches. plugins/theme.ts puts the class on <html>.
 */
export function useTheme() {
  const cookie = useCookie<'light' | 'dark' | null>('theme', { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  const dark = useState('dark', () => cookie.value === 'dark')
  function toggle() {
    dark.value = !dark.value
    cookie.value = dark.value ? 'dark' : 'light'
  }
  return { dark, toggle }
}
