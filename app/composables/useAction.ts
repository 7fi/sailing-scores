/** Whether a request never reached the site: no connection, one too slow to be of use, or the site restarting. */
export const isOffline = (e: unknown) => {
  const error = e as { name?: string; response?: unknown; statusCode?: number } | null
  if (error?.name !== 'FetchError') return false
  return error.statusCode ? [502, 503, 504].includes(error.statusCode) : !error.response
}

/** Messages from an /api/me or /api/manage error (see server/utils/http.ts), or a generic one. */
export function apiErrors(e: unknown): string[] {
  if (isOffline(e)) return ["Couldn't reach the site. Check your connection and try again."]
  const data = (e as { data?: { data?: { errors?: unknown }; message?: unknown } } | null)?.data
  const errors = data?.data?.errors
  if (Array.isArray(errors) && errors.length) return errors.map(String)
  if (typeof data?.message === 'string' && data.message) return [data.message]
  return ['Something went wrong. Try again.']
}

/**
 * Pending state and error messages for a form or button. `run` resolves true on success;
 * on failure the messages land in `errors`.
 */
export function useAction() {
  const pending = ref(false)
  const errors = ref<string[]>([])
  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    pending.value = true
    errors.value = []
    try {
      await fn()
      return true
    } catch (e) {
      errors.value = apiErrors(e)
      return false
    } finally {
      pending.value = false
    }
  }
  return { pending, errors, run }
}
