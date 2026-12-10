import type { Me } from '~~/shared/types/api'

/** Read the session during server rendering (cookies are forwarded); the client reuses the payload. */
export default defineNuxtPlugin(async () => {
  if (!import.meta.server) return
  const me = useMe()
  try {
    me.value = await useRequestFetch()<Me>('/api/me')
  } catch {
    // Signed out if the session can't be read (e.g. the database is down); the page still renders.
  }
})
