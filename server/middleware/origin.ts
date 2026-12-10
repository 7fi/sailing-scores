/**
 * Writes to /api/me and /api/manage are authorized by the session cookie, so refuse ones a browser
 * sent from another site. Better Auth checks its own endpoints. Requests with no Origin header
 * (curl, scripts) carry no cross-site risk and pass.
 */
export default defineEventHandler((event) => {
  if (event.method === 'GET' || event.method === 'HEAD' || event.method === 'OPTIONS') return
  if (!event.path.startsWith('/api/me') && !event.path.startsWith('/api/manage')) return
  const origin = getHeader(event, 'origin')
  if (!origin) return
  let host: string
  try {
    host = new URL(origin).host
  } catch {
    fail(403, 'Bad origin.')
  }
  if (host !== getRequestHost(event, { xForwardedHost: true })) fail(403, 'Cross-site request refused.')
})
